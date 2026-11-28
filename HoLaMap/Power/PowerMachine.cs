using HoLaMap.Models;

namespace HoLaMap.Power
{
    /// <summary>
    /// What the Power page needs to know about a machine, kept in the snapshot so the page works while the database is down.
    /// </summary>
    public class PowerMachine
    {
        /// <summary>
        /// Gets or sets the device ID.
        /// </summary>
        public int Id { get; set; }

        /// <summary>
        /// Gets or sets the name.
        /// </summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the MAC address.
        /// </summary>
        public string Mac { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the IP address.
        /// </summary>
        public string? Ip { get; set; }

        /// <summary>
        /// Gets or sets the MAC address to wake, when it isn't the device's own.
        /// </summary>
        public string? WakeMac { get; set; }

        /// <summary>
        /// Gets or sets the network interface wake packets go out on.
        /// </summary>
        public string? WakeInterface { get; set; }

        /// <summary>
        /// Gets or sets the port checked to tell whether it's up, or null to ping it.
        /// </summary>
        public int? PowerCheckPort { get; set; }

        /// <summary>
        /// Gets or sets its name in Semaphore's inventory, for sleep and power off.
        /// </summary>
        public string? SemaphoreHost { get; set; }

        /// <summary>
        /// Gets or sets the Semaphore inventory it's in, if not the power template's own.
        /// </summary>
        public int? SemaphoreInventoryId { get; set; }

        /// <summary>
        /// Gets or sets whether it can be put to sleep.
        /// </summary>
        public bool CanSleep { get; set; }

        /// <summary>
        /// Gets or sets whether it can be powered off.
        /// </summary>
        public bool CanPowerOff { get; set; }

        /// <summary>
        /// Copies the power settings from a device.
        /// </summary>
        /// <param name="device">The device.</param>
        /// <returns>The machine.</returns>
        public static PowerMachine From(Device device) => new() { Id = device.Id, Name = device.Name, Mac = device.Mac, Ip = device.Ip, WakeMac = device.WakeMac, WakeInterface = device.WakeInterface, PowerCheckPort = device.PowerCheckPort, SemaphoreHost = device.SemaphoreHost, SemaphoreInventoryId = device.SemaphoreInventoryId, CanSleep = device.CanSleep, CanPowerOff = device.CanPowerOff };

        /// <summary>
        /// Builds a device with just the power settings, for the status, wake and power services.
        /// </summary>
        /// <returns>The device, not tracked by the database.</returns>
        public Device ToDevice() => new() { Id = Id, Name = Name, Mac = Mac, Ip = Ip, WakeMac = WakeMac, WakeInterface = WakeInterface, PowerCheckPort = PowerCheckPort, SemaphoreHost = SemaphoreHost, SemaphoreInventoryId = SemaphoreInventoryId, CanSleep = CanSleep, CanPowerOff = CanPowerOff, PowerControl = true };
    }
}