using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace HoLaMap.Migrations
{
    /// <inheritdoc />
    public partial class FirewallZones : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FirewallZones",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    UniFiId = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    VlanIds = table.Column<List<int>>(type: "integer[]", nullable: false),
                    NetworkCount = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FirewallZones", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "FirewallPolicies",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    UniFiId = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    Enabled = table.Column<bool>(type: "boolean", nullable: false),
                    Index = table.Column<int>(type: "integer", nullable: false),
                    Action = table.Column<string>(type: "text", nullable: false),
                    Origin = table.Column<string>(type: "text", nullable: false),
                    SourceZoneId = table.Column<int>(type: "integer", nullable: false),
                    DestinationZoneId = table.Column<int>(type: "integer", nullable: false),
                    SourceAddresses = table.Column<List<string>>(type: "text[]", nullable: false),
                    SourceMacs = table.Column<List<string>>(type: "text[]", nullable: false),
                    SourcePorts = table.Column<List<string>>(type: "text[]", nullable: false),
                    DestinationAddresses = table.Column<List<string>>(type: "text[]", nullable: false),
                    DestinationPorts = table.Column<List<string>>(type: "text[]", nullable: false),
                    Protocol = table.Column<string>(type: "text", nullable: true),
                    ConnectionStates = table.Column<List<string>>(type: "text[]", nullable: false),
                    OtherFilters = table.Column<List<string>>(type: "text[]", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FirewallPolicies", x => x.Id);
                    table.ForeignKey(
                        name: "FK_FirewallPolicies_FirewallZones_DestinationZoneId",
                        column: x => x.DestinationZoneId,
                        principalTable: "FirewallZones",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_FirewallPolicies_FirewallZones_SourceZoneId",
                        column: x => x.SourceZoneId,
                        principalTable: "FirewallZones",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FirewallPolicies_DestinationZoneId",
                table: "FirewallPolicies",
                column: "DestinationZoneId");

            migrationBuilder.CreateIndex(
                name: "IX_FirewallPolicies_SourceZoneId",
                table: "FirewallPolicies",
                column: "SourceZoneId");

            migrationBuilder.CreateIndex(
                name: "IX_FirewallPolicies_UniFiId",
                table: "FirewallPolicies",
                column: "UniFiId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FirewallZones_UniFiId",
                table: "FirewallZones",
                column: "UniFiId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FirewallPolicies");

            migrationBuilder.DropTable(
                name: "FirewallZones");
        }
    }
}
