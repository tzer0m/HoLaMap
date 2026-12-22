namespace HoLaMap.Hosts.Models
{
    /// <summary>
    /// A systemd unit a repo's workflows start or stop on another host over SSH.
    /// </summary>
    public class GitHubRemoteUnit
    {
        /// <summary>
        /// Gets or sets the SSH target as the workflow writes it, like jorah, without any user.
        /// </summary>
        public string Host { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the host name or address the target resolves to in the runner's SSH config, or the target itself.
        /// </summary>
        public string HostName { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the unit name, without .service.
        /// </summary>
        public string Unit { get; set; } = string.Empty;
    }
}