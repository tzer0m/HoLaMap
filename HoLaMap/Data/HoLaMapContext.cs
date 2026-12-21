using HoLaMap.Models;
using Microsoft.EntityFrameworkCore;

namespace HoLaMap.Data
{
    /// <summary>
    /// Database context for HoLaMap.
    /// </summary>
    /// <param name="options">The database context options.</param>
    public class HoLaMapContext(DbContextOptions<HoLaMapContext> options) : DbContext(options)
    {
        /// <summary>
        /// Gets the devices.
        /// </summary>
        public DbSet<Device> Devices => Set<Device>();

        /// <summary>
        /// Gets the ports.
        /// </summary>
        public DbSet<Port> Ports => Set<Port>();

        /// <summary>
        /// Gets the links.
        /// </summary>
        public DbSet<Link> Links => Set<Link>();

        /// <summary>
        /// Gets the networks.
        /// </summary>
        public DbSet<Network> Networks => Set<Network>();

        /// <summary>
        /// Gets the action items.
        /// </summary>
        public DbSet<ActionItem> ActionItems => Set<ActionItem>();

        /// <summary>
        /// Gets the extra MAC addresses of merged devices.
        /// </summary>
        public DbSet<DeviceMac> DeviceMacs => Set<DeviceMac>();

        /// <summary>
        /// Gets the floors.
        /// </summary>
        public DbSet<Floor> Floors => Set<Floor>();

        /// <summary>
        /// Gets the rooms.
        /// </summary>
        public DbSet<Room> Rooms => Set<Room>();

        /// <summary>
        /// Gets the racks.
        /// </summary>
        public DbSet<Rack> Racks => Set<Rack>();

        /// <summary>
        /// Gets the blank and brush panels in racks.
        /// </summary>
        public DbSet<RackPanel> RackPanels => Set<RackPanel>();

        /// <summary>
        /// Gets the cables plugged into patch panel ports.
        /// </summary>
        public DbSet<PatchConnection> PatchConnections => Set<PatchConnection>();

        /// <summary>
        /// Gets the Zigbee devices.
        /// </summary>
        public DbSet<ZigbeeDevice> ZigbeeDevices => Set<ZigbeeDevice>();

        /// <summary>
        /// Gets the Zigbee neighbour table entries.
        /// </summary>
        public DbSet<ZigbeeNeighbor> ZigbeeNeighbors => Set<ZigbeeNeighbor>();

        /// <summary>
        /// Gets the services running on devices.
        /// </summary>
        public DbSet<Service> Services => Set<Service>();

        /// <summary>
        /// Gets the dependencies between services.
        /// </summary>
        public DbSet<ServiceLink> ServiceLinks => Set<ServiceLink>();

        /// <summary>
        /// Gets the Cloudflare tunnels.
        /// </summary>
        public DbSet<Tunnel> Tunnels => Set<Tunnel>();

        /// <summary>
        /// Gets the tunnels' public hostnames.
        /// </summary>
        public DbSet<TunnelRoute> TunnelRoutes => Set<TunnelRoute>();

        /// <summary>
        /// Gets the tasks that run on a schedule.
        /// </summary>
        public DbSet<ScheduledTask> ScheduledTasks => Set<ScheduledTask>();

        /// <summary>
        /// Gets the UniFi firewall zones.
        /// </summary>
        public DbSet<FirewallZone> FirewallZones => Set<FirewallZone>();

        /// <summary>
        /// Gets the UniFi firewall policies.
        /// </summary>
        public DbSet<FirewallPolicy> FirewallPolicies => Set<FirewallPolicy>();

        /// <summary>
        /// Gets the ports each host listens on.
        /// </summary>
        public DbSet<HostPort> HostPorts => Set<HostPort>();

        /// <summary>
        /// Gets each host's ufw rules.
        /// </summary>
        public DbSet<UfwRule> UfwRules => Set<UfwRule>();

        /// <summary>
        /// Configures keys, indexes and relationships.
        /// </summary>
        /// <param name="modelBuilder">The model builder.</param>
        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Device>().HasIndex(device => device.Mac).IsUnique();
            modelBuilder.Entity<Device>().Property(device => device.Kind).HasConversion<string>();
            modelBuilder.Entity<Port>().HasIndex(port => new { port.DeviceId, port.Index }).IsUnique();
            modelBuilder.Entity<Link>().HasOne(link => link.FromPort).WithMany().HasForeignKey(link => link.FromPortId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<Link>().HasOne(link => link.ToDevice).WithMany().HasForeignKey(link => link.ToDeviceId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<Link>().HasOne(link => link.ToPort).WithMany().HasForeignKey(link => link.ToPortId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<Link>().HasIndex(link => link.FromPortId);
            modelBuilder.Entity<Link>().Property(link => link.Source).HasConversion<string>();
            modelBuilder.Entity<Network>().HasIndex(network => network.Name).IsUnique();
            modelBuilder.Entity<ActionItem>().HasIndex(item => new { item.PortId, item.DeviceId }).IsUnique();
            modelBuilder.Entity<DeviceMac>().HasIndex(deviceMac => deviceMac.Mac).IsUnique();
            modelBuilder.Entity<Floor>().HasIndex(floor => floor.Name).IsUnique();
            modelBuilder.Entity<Room>().HasIndex(room => new { room.FloorId, room.Name }).IsUnique();
            modelBuilder.Entity<Room>().HasOne(room => room.Floor).WithMany(floor => floor.Rooms).HasForeignKey(room => room.FloorId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<Rack>().HasIndex(rack => new { rack.RoomId, rack.Name }).IsUnique();
            modelBuilder.Entity<Rack>().HasOne(rack => rack.Room).WithMany(room => room.Racks).HasForeignKey(rack => rack.RoomId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<ZigbeeDevice>().HasIndex(device => device.Ieee).IsUnique();
            modelBuilder.Entity<ZigbeeDevice>().HasOne(device => device.Room).WithMany().HasForeignKey(device => device.RoomId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<ZigbeeNeighbor>().HasOne(neighbor => neighbor.Device).WithMany(device => device.Neighbors).HasForeignKey(neighbor => neighbor.DeviceId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<Device>().HasOne(device => device.WirelessAp).WithMany().HasForeignKey(device => device.WirelessApId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<Device>().HasOne(device => device.Rack).WithMany(rack => rack.Devices).HasForeignKey(device => device.RackId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<RackPanel>().HasOne(panel => panel.Rack).WithMany(rack => rack.Panels).HasForeignKey(panel => panel.RackId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<RackPanel>().Property(panel => panel.Kind).HasConversion<string>();
            modelBuilder.Entity<PatchConnection>().HasOne(connection => connection.RackPanel).WithMany(panel => panel.Connections).HasForeignKey(connection => connection.RackPanelId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<PatchConnection>().HasOne(connection => connection.Device).WithMany().HasForeignKey(connection => connection.DeviceId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<PatchConnection>().HasOne(connection => connection.Port).WithMany().HasForeignKey(connection => connection.PortId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<PatchConnection>().HasIndex(connection => new { connection.RackPanelId, connection.Number, connection.Side }).IsUnique();
            modelBuilder.Entity<PatchConnection>().Property(connection => connection.Side).HasConversion<string>();
            modelBuilder.Entity<PatchConnection>().HasOne(connection => connection.TargetPanel).WithMany().HasForeignKey(connection => connection.TargetPanelId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<PatchConnection>().Property(connection => connection.TargetSide).HasConversion<string>();
            modelBuilder.Entity<Device>().HasOne(device => device.Room).WithMany(room => room.Devices).HasForeignKey(device => device.RoomId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<Service>().HasOne(service => service.Device).WithMany(device => device.Services).HasForeignKey(service => service.DeviceId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<Service>().HasIndex(service => new { service.DeviceId, service.Kind, service.Group, service.Name }).IsUnique();
            modelBuilder.Entity<Service>().HasOne(service => service.DeployedBy).WithMany().HasForeignKey(service => service.DeployedById).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<Service>().Property(service => service.Kind).HasConversion<string>();
            modelBuilder.Entity<Service>().Property(service => service.Source).HasConversion<string>();
            modelBuilder.Entity<Service>().Property(service => service.Category).HasConversion<string>();
            modelBuilder.Entity<ServiceLink>().HasOne(link => link.FromService).WithMany().HasForeignKey(link => link.FromServiceId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<ServiceLink>().HasOne(link => link.ToService).WithMany().HasForeignKey(link => link.ToServiceId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<ServiceLink>().HasIndex(link => new { link.FromServiceId, link.ToServiceId }).IsUnique();
            modelBuilder.Entity<ServiceLink>().Property(link => link.Kind).HasConversion<string>();
            modelBuilder.Entity<Tunnel>().HasIndex(tunnel => tunnel.CloudflareId).IsUnique();
            modelBuilder.Entity<Tunnel>().HasOne(tunnel => tunnel.Device).WithMany().HasForeignKey(tunnel => tunnel.DeviceId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<TunnelRoute>().HasOne(route => route.Tunnel).WithMany(tunnel => tunnel.Routes).HasForeignKey(route => route.TunnelId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<TunnelRoute>().HasOne(route => route.Service).WithMany().HasForeignKey(route => route.ServiceId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<TunnelRoute>().HasIndex(route => new { route.TunnelId, route.Hostname, route.Path }).IsUnique();
            modelBuilder.Entity<ScheduledTask>().HasIndex(task => new { task.Source, task.ExternalId }).IsUnique();
            modelBuilder.Entity<ScheduledTask>().Property(task => task.Source).HasConversion<string>();
            modelBuilder.Entity<ScheduledTask>().HasOne(task => task.Device).WithMany().HasForeignKey(task => task.DeviceId).OnDelete(DeleteBehavior.SetNull);
            modelBuilder.Entity<FirewallZone>().HasIndex(zone => zone.UniFiId).IsUnique();
            modelBuilder.Entity<FirewallPolicy>().HasIndex(policy => policy.UniFiId).IsUnique();
            modelBuilder.Entity<FirewallPolicy>().HasOne(policy => policy.SourceZone).WithMany(zone => zone.Policies).HasForeignKey(policy => policy.SourceZoneId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<FirewallPolicy>().HasOne(policy => policy.DestinationZone).WithMany().HasForeignKey(policy => policy.DestinationZoneId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<FirewallPolicy>().Property(policy => policy.Action).HasConversion<string>();
            modelBuilder.Entity<HostPort>().HasOne(port => port.Device).WithMany().HasForeignKey(port => port.DeviceId).OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<UfwRule>().HasOne(rule => rule.Device).WithMany().HasForeignKey(rule => rule.DeviceId).OnDelete(DeleteBehavior.Cascade);
        }
    }
}