namespace HoLaMap.Models
{
    /// <summary>
    /// A port a host is listening on, as its last report said.
    /// </summary>
    public class HostPort
    {
        /// <summary>
        /// Gets or sets the identifier.
        /// </summary>
        public int Id { get; set; }

        /// <summary>
        /// Gets or sets the identifier of the host.
        /// </summary>
        public int DeviceId { get; set; }

        /// <summary>
        /// Gets or sets the host.
        /// </summary>
        public Device Device { get; set; } = null!;

        /// <summary>
        /// Gets or sets tcp or udp.
        /// </summary>
        public string Protocol { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the address it listens on, like 0.0.0.0, :: or 127.0.0.1.
        /// </summary>
        public string Address { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the port number.
        /// </summary>
        public int Port { get; set; }

        /// <summary>
        /// Gets or sets the process holding it, or empty when the kernel does, like NFS.
        /// </summary>
        public string Process { get; set; } = string.Empty;
    }
}