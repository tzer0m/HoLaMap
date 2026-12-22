using System.Text.RegularExpressions;
using HoLaMap.Hosts.Models;

namespace HoLaMap.Hosts
{
    /// <summary>
    /// Reads the output of ss -tulnpH, or the older ss -tlnpH with TCP only.
    /// </summary>
    public static class PortsParser
    {
        /// <summary>
        /// Reads each listening socket from lines like tcp LISTEN 0 512 127.0.0.1:5152 0.0.0.0:* users:(("PourCast",pid=1234,fd=230)) or udp UNCONN 0 0 0.0.0.0:4569 0.0.0.0:* users:(("asterisk",pid=1430,fd=19)).
        /// </summary>
        /// <param name="output">The output of ss.</param>
        /// <returns>The sockets, once each per protocol, address, port and process. A socket the kernel holds, like NFS, has no process.</returns>
        public static List<ListeningPort> Parse(string output)
        {
            List<ListeningPort> ports = [];
            foreach (string line in output.ReplaceLineEndings("\n").Split('\n', StringSplitOptions.RemoveEmptyEntries))
            {
                string[] columns = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                // Asking for TCP and UDP adds the protocol as the first column.
                int offset = columns.Length > 0 && columns[0] is "tcp" or "udp" ? 1 : 0;
                string local = columns.Length > 3 + offset ? columns[3 + offset] : string.Empty;
                int colon = local.LastIndexOf(':');
                if (colon < 0 || !int.TryParse(local[(colon + 1)..], out int port))
                {
                    continue;
                }
                // Addresses come as 0.0.0.0, [::], * or 127.0.0.53%lo, with the interface after the %, which can follow the brackets, like [fd7a::1]%tailscale0.
                string address = local[..colon];
                int percent = address.IndexOf('%');
                address = (percent >= 0 ? address[..percent] : address).Trim('[', ']');
                Match process = Regex.Match(line, "\"([^\"]+)\",pid=");
                ports.Add(new ListeningPort { Protocol = offset == 1 ? columns[0] : "tcp", Address = address, Port = port, Process = process.Success ? process.Groups[1].Value : string.Empty });
            }
            return [.. ports.DistinctBy(item => (item.Protocol, item.Address, item.Port, item.Process))];
        }
    }
}