using HoLaMap.Models;
using HoLaMap.Power;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.Extensions.Options;

namespace HoLaMap.Pages.Power
{
    /// <summary>
    /// A phone-sized list of the Power page's machines and their buttons, installable on its own as an app.
    /// </summary>
    /// <param name="store">The machines, from the database or its snapshot.</param>
    /// <param name="options">The power settings.</param>
    public class MobileModel(PowerMachineStore store, IOptions<PowerOptions> options) : PageModel
    {
        /// <summary>
        /// The machines on the page, by name.
        /// </summary>
        public List<Device> Machines { get; private set; } = [];

        /// <summary>
        /// How often the page refreshes each machine's status, in milliseconds.
        /// </summary>
        public int RefreshIntervalMs { get; private set; }

        /// <summary>
        /// Whether the database couldn't be reached, so the machines come from the snapshot.
        /// </summary>
        public bool Offline { get; private set; }

        /// <summary>
        /// When the snapshot was saved, in local time, when it's being used.
        /// </summary>
        public DateTime? SavedAt { get; private set; }

        /// <summary>
        /// Loads the machines.
        /// </summary>
        /// <returns>A task that completes when the machines have loaded.</returns>
        public async Task OnGetAsync()
        {
            PowerMachineList list = await store.LoadAsync();
            Machines = list.Machines;
            Offline = list.Offline;
            SavedAt = list.SavedAt?.ToLocalTime();
            RefreshIntervalMs = options.Value.RefreshIntervalMs;
        }
    }
}