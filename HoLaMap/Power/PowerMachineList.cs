using HoLaMap.Models;

namespace HoLaMap.Power
{
    /// <summary>
    /// The machines on the Power page, and whether they came from the snapshot because the database couldn't be reached.
    /// </summary>
    public class PowerMachineList
    {
        /// <summary>
        /// Gets or sets the machines, by name.
        /// </summary>
        public List<Device> Machines { get; set; } = [];

        /// <summary>
        /// Gets or sets whether the database couldn't be reached.
        /// </summary>
        public bool Offline { get; set; }

        /// <summary>
        /// Gets or sets when the snapshot used was saved (UTC), or null if the machines came from the database or there's no snapshot.
        /// </summary>
        public DateTime? SavedAt { get; set; }
    }
}