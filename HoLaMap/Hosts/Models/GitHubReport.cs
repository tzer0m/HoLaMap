namespace HoLaMap.Hosts.Models
{
    /// <summary>
    /// A host's self-hosted GitHub Actions runners, as its report script sends them.
    /// </summary>
    public class GitHubReport
    {
        /// <summary>
        /// Gets or sets the runners.
        /// </summary>
        public List<GitHubRunner> Runners { get; set; } = [];
    }
}