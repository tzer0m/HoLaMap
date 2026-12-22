namespace HoLaMap.UniFi
{
    /// <summary>
    /// Settings for the firewall layer, from the Firewall section.
    /// </summary>
    public class FirewallOptions
    {
        /// <summary>
        /// Gets or sets ports to leave out of each host's open ports, like 111, or 41641/udp for one protocol only.
        /// </summary>
        public List<string> IgnoredPorts { get; set; } = [];

        /// <summary>
        /// Gets or sets processes whose ports are left out, like rpcbind, or cloudflared/udp for one protocol only.
        /// </summary>
        public List<string> IgnoredProcesses { get; set; } = [];

        /// <summary>
        /// Gets or sets whether UDP ports in Linux's temporary range, 32768 to 60999, are left out, since they're outgoing connections that change on every restart.
        /// </summary>
        public bool IgnoreTemporaryUdp { get; set; } = true;
    }
}