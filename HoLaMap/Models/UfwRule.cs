namespace HoLaMap.Models
{
    /// <summary>
    /// A rule from a host's ufw, IPv4 only since each IPv6 rule repeats one.
    /// </summary>
    public class UfwRule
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
        /// Gets or sets the rule's place in ufw's list.
        /// </summary>
        public int Order { get; set; }

        /// <summary>
        /// Gets or sets the ports, like 22, 80,443 or 10000:20000, or the To column as it was when it isn't ports.
        /// </summary>
        public string Ports { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets tcp or udp, or null for both.
        /// </summary>
        public string? Protocol { get; set; }

        /// <summary>
        /// Gets or sets the app profile the rule came from, like Nginx Full.
        /// </summary>
        public string? Profile { get; set; }

        /// <summary>
        /// Gets or sets the interface it's limited to, like tailscale0.
        /// </summary>
        public string? Interface { get; set; }

        /// <summary>
        /// Gets or sets the action, like ALLOW IN, DENY IN or LIMIT IN.
        /// </summary>
        public string Action { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets where it allows or denies from, like Anywhere or 192.168.10.0/24.
        /// </summary>
        public string From { get; set; } = string.Empty;
    }
}