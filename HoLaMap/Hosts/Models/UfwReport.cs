using HoLaMap.Models;

namespace HoLaMap.Hosts.Models
{
    /// <summary>
    /// What a host's ufw status said.
    /// </summary>
    public class UfwReport
    {
        /// <summary>
        /// Gets or sets active, inactive or not installed.
        /// </summary>
        public string Status { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets what happens to incoming traffic no rule matches, like deny, or null if ufw didn't say.
        /// </summary>
        public string? DefaultIncoming { get; set; }

        /// <summary>
        /// Gets or sets the IPv4 rules, in order.
        /// </summary>
        public List<UfwRule> Rules { get; set; } = [];
    }
}