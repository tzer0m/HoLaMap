using System.Text.Json;
using System.Text.Json.Serialization;
using HoLaMap.UniFi.Models;
using Microsoft.Extensions.Options;

namespace HoLaMap.UniFi
{
    /// <summary>
    /// Reads data from the UniFi Network API using an API key, from the classic API and the Integration API.
    /// </summary>
    /// <param name="http">The HTTP client.</param>
    /// <param name="options">The UniFi settings.</param>
    public class UniFiClient(HttpClient http, IOptions<UniFiOptions> options)
    {
        /// <summary>
        /// JSON options tolerant of numbers sent as strings.
        /// </summary>
        private readonly JsonSerializerOptions JsonOptions = new() { NumberHandling = JsonNumberHandling.AllowReadingFromString };

        /// <summary>
        /// The Integration API's ID for the configured site, once looked up.
        /// </summary>
        private string? integrationSiteId;

        /// <summary>
        /// Gets all UniFi devices with their port tables.
        /// </summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The devices.</returns>
        public Task<List<UniFiDevice>> GetDevicesAsync(CancellationToken cancellationToken) => GetAsync<UniFiDevice>("stat/device", cancellationToken);

        /// <summary>
        /// Gets all currently connected clients.
        /// </summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The clients.</returns>
        public Task<List<UniFiStation>> GetActiveClientsAsync(CancellationToken cancellationToken) => GetAsync<UniFiStation>("stat/sta", cancellationToken);

        /// <summary>
        /// Gets all networks.
        /// </summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The networks.</returns>
        public Task<List<UniFiNetwork>> GetNetworksAsync(CancellationToken cancellationToken) => GetAsync<UniFiNetwork>("rest/networkconf", cancellationToken);

        /// <summary>
        /// Gets all port profiles.
        /// </summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The port profiles.</returns>
        public Task<List<UniFiPortProfile>> GetPortProfilesAsync(CancellationToken cancellationToken) => GetAsync<UniFiPortProfile>("rest/portconf", cancellationToken);

        /// <summary>
        /// Gets every record from an Integration API list for the configured site, like firewall/zones, reading page by page.
        /// </summary>
        /// <param name="path">Path relative to the site.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The records.</returns>
        public async Task<List<JsonElement>> GetIntegrationListAsync(string path, CancellationToken cancellationToken)
        {
            if (integrationSiteId == null)
            {
                // The Integration API names sites by UUID, so the configured site is found by its classic name.
                List<JsonElement> sites = await GetPagesAsync("sites", cancellationToken);
                JsonElement site = sites.FirstOrDefault(item => item.TryGetProperty("internalReference", out JsonElement reference) && reference.GetString() == options.Value.Site);
                if (site.ValueKind == JsonValueKind.Undefined)
                {
                    site = sites.FirstOrDefault();
                }
                integrationSiteId = site.ValueKind == JsonValueKind.Object ? site.GetProperty("id").GetString() : null;
                if (integrationSiteId == null)
                {
                    throw new InvalidOperationException("UniFi's Integration API returned no sites.");
                }
            }
            return await GetPagesAsync($"sites/{integrationSiteId}/{path}", cancellationToken);
        }

        /// <summary>
        /// Reads every page of an Integration API list.
        /// </summary>
        /// <param name="path">Path relative to the Integration API.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The records from every page.</returns>
        private async Task<List<JsonElement>> GetPagesAsync(string path, CancellationToken cancellationToken)
        {
            UniFiOptions settings = options.Value;
            List<JsonElement> records = [];
            int total = int.MaxValue;
            while (records.Count < total)
            {
                using HttpRequestMessage request = new(HttpMethod.Get, new Uri(new Uri(settings.BaseUrl), $"proxy/network/integration/v1/{path}?offset={records.Count}&limit=200"));
                request.Headers.Add("X-API-KEY", settings.ApiKey);
                using HttpResponseMessage response = await http.SendAsync(request, cancellationToken);
                response.EnsureSuccessStatusCode();
                using JsonDocument page = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
                List<JsonElement> data = [.. page.RootElement.GetProperty("data").EnumerateArray().Select(item => item.Clone())];
                if (data.Count == 0)
                {
                    break;
                }
                records.AddRange(data);
                total = page.RootElement.TryGetProperty("totalCount", out JsonElement count) && count.TryGetInt32(out int value) ? value : records.Count;
            }
            return records;
        }

        /// <summary>
        /// Gets the data array from a classic API endpoint.
        /// </summary>
        /// <typeparam name="T">The record type.</typeparam>
        /// <param name="path">Path relative to the site.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The records.</returns>
        private async Task<List<T>> GetAsync<T>(string path, CancellationToken cancellationToken)
        {
            UniFiOptions settings = options.Value;
            using HttpRequestMessage request = new(HttpMethod.Get, new Uri(new Uri(settings.BaseUrl), $"proxy/network/api/s/{settings.Site}/{path}"));
            request.Headers.Add("X-API-KEY", settings.ApiKey);
            using HttpResponseMessage response = await http.SendAsync(request, cancellationToken);
            response.EnsureSuccessStatusCode();
            UniFiResponse<T>? body = await response.Content.ReadFromJsonAsync<UniFiResponse<T>>(JsonOptions, cancellationToken);
            return body?.Data ?? [];
        }
    }
}