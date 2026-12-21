namespace HoLaMap.Graph
{
    /// <summary>
    /// A ufw rule as shown in a host's details.
    /// </summary>
    public class GraphUfwRule
    {
        /// <summary>
        /// The ports, protocol, profile and interface, like 80,443/tcp (Nginx Full).
        /// </summary>
        public string To { get; set; } = string.Empty;

        /// <summary>
        /// The action, like ALLOW IN.
        /// </summary>
        public string Action { get; set; } = string.Empty;

        /// <summary>
        /// Where it allows or denies from.
        /// </summary>
        public string From { get; set; } = string.Empty;

        /// <summary>
        /// Whether anything listens on its ports.
        /// </summary>
        public bool Used { get; set; }
    }
}