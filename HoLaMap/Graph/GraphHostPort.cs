namespace HoLaMap.Graph
{
    /// <summary>
    /// A port a host listens on, and whether its own firewall lets the network reach it.
    /// </summary>
    public class GraphHostPort
    {
        /// <summary>
        /// tcp or udp.
        /// </summary>
        public string Protocol { get; set; } = string.Empty;

        /// <summary>
        /// The port number.
        /// </summary>
        public int Port { get; set; }

        /// <summary>
        /// The process holding it, or empty when the kernel does.
        /// </summary>
        public string Process { get; set; } = string.Empty;

        /// <summary>
        /// The address it listens on, empty when it's every address.
        /// </summary>
        public string Address { get; set; } = string.Empty;

        /// <summary>
        /// Who ufw lets in, like Anywhere or 192.168.10.0/24, or why it's open or closed, like No ufw or Blocked by ufw.
        /// </summary>
        public string Reach { get; set; } = string.Empty;

        /// <summary>
        /// Whether the network can reach it.
        /// </summary>
        public bool Open { get; set; }
    }
}