namespace HoLaMap.Hosts.Models
{
    /// <summary>
    /// A self-hosted GitHub Actions runner on a host, with the repos it has deployed.
    /// </summary>
    public class GitHubRunner
    {
        /// <summary>
        /// Gets or sets the systemd unit it runs as, without the .service suffix.
        /// </summary>
        public string Service { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets its name on GitHub.
        /// </summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the account or organisation it serves, like https://github.com/tzer0m.
        /// </summary>
        public string Url { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the repos it has checked out.
        /// </summary>
        public List<GitHubRepo> Repos { get; set; } = [];
    }
}