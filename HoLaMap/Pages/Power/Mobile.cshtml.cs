using HoLaMap.Data;
using HoLaMap.Models;
using HoLaMap.Power;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HoLaMap.Pages.Power
{
    /// <summary>
    /// A phone-sized list of the Power page's machines and their buttons, installable on its own as an app.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="options">The power settings.</param>
    public class MobileModel(HoLaMapContext context, IOptions<PowerOptions> options) : PageModel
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
        /// Loads the machines.
        /// </summary>
        /// <returns>A task that completes when the machines have loaded.</returns>
        public async Task OnGetAsync()
        {
            Machines = await context.Devices.Where(device => device.PowerControl).OrderBy(device => device.Name).ToListAsync();
            RefreshIntervalMs = options.Value.RefreshIntervalMs;
        }
    }
}