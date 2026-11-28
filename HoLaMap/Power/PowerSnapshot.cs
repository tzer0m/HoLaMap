namespace HoLaMap.Power
{
    /// <summary>
    /// The machines on the Power page as last read from the database, saved to a file.
    /// </summary>
    public class PowerSnapshot
    {
        /// <summary>
        /// Gets or sets when they were read (UTC).
        /// </summary>
        public DateTime SavedAt { get; set; }

        /// <summary>
        /// Gets or sets the machines.
        /// </summary>
        public List<PowerMachine> Machines { get; set; } = [];
    }
}