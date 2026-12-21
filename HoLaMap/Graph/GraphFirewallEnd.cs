namespace HoLaMap.Graph
{
    /// <summary>
    /// One end of a firewall rule: a whole zone, a device in it, or an address HoLaMap doesn't know.
    /// </summary>
    public class GraphFirewallEnd
    {
        /// <summary>
        /// The zone ID.
        /// </summary>
        public string Zone { get; set; } = string.Empty;

        /// <summary>
        /// The device's node ID, when the rule names one HoLaMap knows by its IP or MAC.
        /// </summary>
        public string Device { get; set; } = string.Empty;

        /// <summary>
        /// The device's name, or the address when it's not a known device, or empty for the whole zone.
        /// </summary>
        public string Label { get; set; } = string.Empty;
    }
}