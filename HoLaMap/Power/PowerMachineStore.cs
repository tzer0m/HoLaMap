using System.Text.Json;
using HoLaMap.Data;
using HoLaMap.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HoLaMap.Power
{
    /// <summary>
    /// Reads the machines on the Power page from the database, saving a snapshot each time, and falls back to that snapshot when the database (on Robert) can't be reached, so machines can still be woken.
    /// </summary>
    /// <param name="scopeFactory">Factory for a scope per database read.</param>
    /// <param name="options">The power settings.</param>
    /// <param name="logger">The logger.</param>
    public class PowerMachineStore(IServiceScopeFactory scopeFactory, IOptions<PowerOptions> options, ILogger<PowerMachineStore> logger)
    {
        /// <summary>
        /// Guards the shared state below, since one store serves every request.
        /// </summary>
        private readonly Lock gate = new();

        /// <summary>
        /// When to next try the database after it couldn't be reached (UTC).
        /// </summary>
        private DateTime retryAfter = DateTime.MinValue;

        /// <summary>
        /// The machines last written to the snapshot, as JSON, so an unchanged list isn't rewritten on every status check.
        /// </summary>
        private string? written;

        /// <summary>
        /// When the snapshot was last written (UTC).
        /// </summary>
        private DateTime writtenAt = DateTime.MinValue;

        /// <summary>
        /// Gets whether the database was found to be down recently, so pages shouldn't wait on it again yet.
        /// </summary>
        public bool DatabaseDown
        {
            get
            {
                lock (gate)
                {
                    return DateTime.UtcNow < retryAfter;
                }
            }
        }

        /// <summary>
        /// Notes that the database couldn't be reached, so it isn't tried again for a while.
        /// </summary>
        public void MarkDown()
        {
            lock (gate)
            {
                retryAfter = DateTime.UtcNow.AddSeconds(options.Value.DatabaseRetrySeconds);
            }
        }

        /// <summary>
        /// Gets the machines from the database, or from the snapshot if it can't be reached in time.
        /// </summary>
        /// <returns>The machines, by name.</returns>
        public async Task<PowerMachineList> LoadAsync()
        {
            if (!DatabaseDown)
            {
                try
                {
                    using IServiceScope scope = scopeFactory.CreateScope();
                    HoLaMapContext context = scope.ServiceProvider.GetRequiredService<HoLaMapContext>();
                    using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(options.Value.DatabaseTimeoutSeconds));
                    List<Device> devices = await context.Devices.AsNoTracking().Where(device => device.PowerControl).OrderBy(device => device.Name).ToListAsync(timeout.Token);
                    await SaveAsync(devices);
                    return new PowerMachineList { Machines = devices };
                }
                catch (Exception exception)
                {
                    logger.LogWarning(exception, "Power: couldn't read the machines from the database, so the snapshot is used");
                    MarkDown();
                }
            }
            return await ReadAsync();
        }

        /// <summary>
        /// Writes the machines to the snapshot when they've changed, or at least every few minutes so its time stays current. A failed write is logged and otherwise ignored.
        /// </summary>
        /// <param name="devices">The machines, from the database.</param>
        /// <returns>A task that completes when the snapshot is written.</returns>
        private async Task SaveAsync(List<Device> devices)
        {
            List<PowerMachine> machines = [.. devices.Select(PowerMachine.From)];
            string json = JsonSerializer.Serialize(machines, JsonSerializerOptions.Web);
            DateTime now = DateTime.UtcNow;
            lock (gate)
            {
                if (json == written && now - writtenAt < TimeSpan.FromMinutes(5))
                {
                    return;
                }
                written = json;
                writtenAt = now;
            }
            try
            {
                string path = SnapshotPath();
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                // Written beside the snapshot then moved over it, so a reader never sees half a file.
                string temporary = $"{path}.tmp";
                await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(new PowerSnapshot { SavedAt = now, Machines = machines }, JsonSerializerOptions.Web));
                File.Move(temporary, path, true);
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception, "Power: couldn't write the snapshot");
            }
        }

        /// <summary>
        /// Reads the machines from the snapshot.
        /// </summary>
        /// <returns>The machines marked as offline, or none if there's no snapshot.</returns>
        private async Task<PowerMachineList> ReadAsync()
        {
            try
            {
                PowerSnapshot? snapshot = JsonSerializer.Deserialize<PowerSnapshot>(await File.ReadAllTextAsync(SnapshotPath()), JsonSerializerOptions.Web);
                if (snapshot != null)
                {
                    return new PowerMachineList { Machines = [.. snapshot.Machines.Select(machine => machine.ToDevice()).OrderBy(device => device.Name)], Offline = true, SavedAt = snapshot.SavedAt };
                }
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception, "Power: couldn't read the snapshot");
            }
            return new PowerMachineList { Offline = true };
        }

        /// <summary>
        /// Gets where the snapshot is kept: the setting if given, else HoLaMap's folder in the user's local data, outside the app's own folder so deploys don't wipe it.
        /// </summary>
        /// <returns>The path.</returns>
        private string SnapshotPath() => options.Value.SnapshotPath.Length > 0 ? options.Value.SnapshotPath : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HoLaMap", "power.json");
    }
}