namespace HoLaMap.Hosts.Models
{
    /// <summary>
    /// A repo a self-hosted runner has checked out, with the systemd units its workflows start or restart.
    /// </summary>
    public class GitHubRepo
    {
        /// <summary>
        /// Gets or sets the repo's name, like HoLaMap.
        /// </summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the repo's address on GitHub, like https://github.com/tzer0m/HoLaMap.
        /// </summary>
        public string Url { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the units its workflows start, stop or restart, without the .service suffix.
        /// </summary>
        public List<string> Units { get; set; } = [];

        /// <summary>
        /// Gets or sets the units its workflows start or stop on other hosts over SSH.
        /// </summary>
        public List<GitHubRemoteUnit> Remote { get; set; } = [];
    }
}