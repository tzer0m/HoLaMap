namespace HoLaMap.Hosts.Models
{
    /// <summary>
    /// A TCP or UDP port a process on a host is listening on.
    /// </summary>
    public class ListeningPort
    {
        /// <summary>
        /// Gets or sets the process name, which Linux cuts to 15 characters.
        /// </summary>
        public string Process { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets tcp or udp.
        /// </summary>
        public string Protocol { get; set; } = "tcp";

        /// <summary>
        /// Gets or sets the address it listens on, like 0.0.0.0, :: or 127.0.0.1.
        /// </summary>
        public string Address { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the port.
        /// </summary>
        public int Port { get; set; }
    }
}