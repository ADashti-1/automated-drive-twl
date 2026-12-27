using NUnit.Framework;
using RobotArena.Core;
using UnityEngine;

namespace RobotArena.Tests
{
    public sealed class RobotValidationTests
    {
        private ComponentCatalog catalog;
        private RobotValidationEngine validator;

        [SetUp]
        public void SetUp()
        {
            catalog = new ComponentCatalog();
            validator = new RobotValidationEngine(catalog);
        }

        [Test]
        public void ValidTwoWheelDrive_HasNoHardErrors()
        {
            var blueprint = BuildDriveRobot("battery-12v", "driver-25a", "motor-dc-torque", 2);
            var report = validator.Evaluate(blueprint);
            Assert.That(report.IsCompatible, Is.True, string.Join("\n", report.Issues.ConvertAll(issue => issue.Message)));
            Assert.That(report.Statistics.TopSpeedMetresPerSecond, Is.GreaterThan(0));
        }

        [Test]
        public void SevenVoltBattery_WarnsForTwelveVoltMotors()
        {
            var report = validator.Evaluate(BuildDriveRobot("battery-7v4", "driver-25a", "motor-dc-torque", 2));
            Assert.That(report.Issues.Exists(issue => issue.Message.Contains("under-volted")), Is.True);
        }

        [Test]
        public void TenAmpDriver_RejectsTwoHighTorqueMotors()
        {
            var report = validator.Evaluate(BuildDriveRobot("battery-12v", "driver-10a", "motor-dc-torque", 2));
            Assert.That(report.Issues.Exists(issue => issue.Message.Contains("driver's rating")), Is.True);
        }

        [Test]
        public void DetachedPart_IsAStructuralError()
        {
            var blueprint = new RobotBlueprint();
            blueprint.components.Add(new BlueprintComponent { instanceId = "chassis", componentId = "chassis-basic", position = Vector3.zero });
            blueprint.components.Add(new BlueprintComponent { instanceId = "wheel", componentId = "wheel-large", position = Vector3.right });
            var report = validator.Evaluate(blueprint);
            Assert.That(report.Issues.Exists(issue => issue.Message.Contains("no structural attachment")), Is.True);
        }

        private RobotBlueprint BuildDriveRobot(string batteryId, string driverId, string motorId, int motorCount)
        {
            var blueprint = new RobotBlueprint();
            Add(blueprint, "chassis", "chassis-basic", Vector3.zero, false);
            Add(blueprint, "battery", batteryId, Vector3.up, true);
            Add(blueprint, "driver", driverId, Vector3.up * 1.1f, true);
            for (var index = 0; index < 2; index++) Add(blueprint, "wheel" + index, "wheel-large", new Vector3(index == 0 ? -1 : 1, 0, 0), false);
            for (var index = 0; index < motorCount; index++) Add(blueprint, "motor" + index, motorId, new Vector3(index == 0 ? -0.5f : 0.5f, 0.5f, 0), true);
            return blueprint;
        }

        private static void Add(RobotBlueprint blueprint, string instanceId, string componentId, Vector3 position, bool powered)
        {
            blueprint.components.Add(new BlueprintComponent { instanceId = instanceId, componentId = componentId, position = position });
            if (instanceId != "chassis") blueprint.connections.Add(new BlueprintConnection { fromInstanceId = "chassis", toInstanceId = instanceId, type = ConnectionType.Structural });
            if (powered) blueprint.connections.Add(new BlueprintConnection { fromInstanceId = "battery", toInstanceId = instanceId, type = ConnectionType.ElectricalPower });
        }
    }
}
