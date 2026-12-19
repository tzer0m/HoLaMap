using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HoLaMap.Migrations
{
    /// <inheritdoc />
    public partial class ServiceDeployments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DeployedById",
                table: "Services",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Repository",
                table: "Services",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Services_DeployedById",
                table: "Services",
                column: "DeployedById");

            migrationBuilder.AddForeignKey(
                name: "FK_Services_Services_DeployedById",
                table: "Services",
                column: "DeployedById",
                principalTable: "Services",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Services_Services_DeployedById",
                table: "Services");

            migrationBuilder.DropIndex(
                name: "IX_Services_DeployedById",
                table: "Services");

            migrationBuilder.DropColumn(
                name: "DeployedById",
                table: "Services");

            migrationBuilder.DropColumn(
                name: "Repository",
                table: "Services");
        }
    }
}
