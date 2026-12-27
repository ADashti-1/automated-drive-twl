using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace RobotArena.Core
{
    public enum ValidationSeverity { Error, Warning, Suggestion }
    public sealed class ValidationIssue
    {
        public ValidationSeverity Severity;
        public string Message;
    }
    public sealed class RobotStatistics
    {
        public float MassKg;
        public int Cost;
        public Vector3 CentreOfMass;
        public float CurrentAmps;
        public float BatteryLifeMinutes;
        public float TopSpeedMetresPerSecond;
        public float TorqueNm;
        public float Stability;
        public int ComponentCount;
    }
    public sealed class ValidationReport
    {
        public readonly List<ValidationIssue> Issues = new List<ValidationIssue>();
        public readonly RobotStatistics Statistics = new RobotStatistics();
        public bool IsCompatible => !Issues.Any(issue => issue.Severity == ValidationSeverity.Error);
        public void Add(ValidationSeverity severity, string message) => Issues.Add(new ValidationIssue { Severity = severity, Message = message });
    }

    public sealed class RobotValidationEngine
    {
        private readonly ComponentCatalog catalog;
        private sealed class ResolvedComponent
        {
            public BlueprintComponent Part;
            public ComponentDefinition Definition;
        }
        public RobotValidationEngine(ComponentCatalog catalog) => this.catalog = catalog;

        public ValidationReport Evaluate(RobotBlueprint blueprint)
        {
            var report = new ValidationReport();
            var parts = blueprint.components.Select(part => new ResolvedComponent { Part = part, Definition = catalog.Get(part.componentId) }).Where(pair => pair.Definition != null).ToList();
            report.Statistics.ComponentCount = parts.Count;
            if (parts.Count != blueprint.components.Count) report.Add(ValidationSeverity.Error, "Blueprint contains unknown component versions.");
            var chassis = parts.Where(pair => pair.Definition.Category == ComponentCategory.Chassis).ToList();
            if (!chassis.Any()) report.Add(ValidationSeverity.Error, "A robot needs a chassis.");
            if (chassis.Count > 1) report.Add(ValidationSeverity.Warning, "Multiple chassis components may make the frame difficult to balance.");
            foreach (var part in parts)
            {
                report.Statistics.MassKg += part.Definition.MassKg;
                report.Statistics.Cost += part.Definition.Cost;
                report.Statistics.CentreOfMass += part.Part.position * part.Definition.MassKg;
                if (part.Definition.Category != ComponentCategory.Chassis && !HasConnection(blueprint, part.Part.instanceId, ConnectionType.Structural)) report.Add(ValidationSeverity.Error, part.Definition.DisplayName + " has no structural attachment.");
            }
            if (report.Statistics.MassKg > 0) report.Statistics.CentreOfMass /= report.Statistics.MassKg;
            EvaluateElectrical(blueprint, parts, report);
            EvaluateMechanics(parts, report);
            return report;
        }

        private static bool HasConnection(RobotBlueprint blueprint, string instanceId, ConnectionType type) => blueprint.connections.Any(connection => connection.type == type && (connection.fromInstanceId == instanceId || connection.toInstanceId == instanceId));

        private static void EvaluateElectrical(RobotBlueprint blueprint, List<ResolvedComponent> parts, ValidationReport report)
        {
            var batteries = parts.Where(pair => pair.Definition.Category == ComponentCategory.Battery).ToList();
            var drivers = parts.Where(pair => pair.Definition.Category == ComponentCategory.Electronics && pair.Definition.MaximumCurrent > 1).ToList();
            var powered = parts.Where(pair => pair.Definition.RequiresPower).ToList();
            report.Statistics.CurrentAmps = powered.Where(pair => !(pair.Definition.Category == ComponentCategory.Electronics && pair.Definition.MaximumCurrent > 1)).Sum(pair => pair.Definition.MaximumCurrent);
            if (powered.Any() && !batteries.Any()) report.Add(ValidationSeverity.Error, "Powered components need a battery.");
            if (powered.Any() && !drivers.Any(pair => pair.Definition.MaximumCurrent > 1)) report.Add(ValidationSeverity.Error, "Powered motors need a motor driver.");
            if (!batteries.Any()) return;
            var battery = batteries.OrderByDescending(pair => pair.Definition.BatteryContinuousAmps).First().Definition;
            if (report.Statistics.CurrentAmps > battery.BatteryContinuousAmps) report.Add(ValidationSeverity.Error, "Battery supplies " + battery.BatteryContinuousAmps + "A but the robot demands " + report.Statistics.CurrentAmps.ToString("0.0") + "A.");
            report.Statistics.BatteryLifeMinutes = report.Statistics.CurrentAmps > 0 ? battery.BatteryWattHours / (battery.BatteryVoltage * report.Statistics.CurrentAmps) * 60f : 0;
            foreach (var component in powered)
            {
                if ((component.Definition.Category == ComponentCategory.Motor || component.Definition.Category == ComponentCategory.Weapon) && component.Definition.MaximumVoltage > 0 && battery.BatteryVoltage < component.Definition.MaximumVoltage * 0.8f) report.Add(ValidationSeverity.Warning, component.Definition.DisplayName + " is under-volted by the " + battery.BatteryVoltage + "V battery.");
                if ((component.Definition.Category == ComponentCategory.Sensor || component.Definition.Category == ComponentCategory.Electronics) && component.Definition.MaximumVoltage > 0 && battery.BatteryVoltage > component.Definition.MaximumVoltage * 1.1f && component.Definition.MaximumCurrent <= 1) report.Add(ValidationSeverity.Error, component.Definition.DisplayName + " needs a voltage regulator for the " + battery.BatteryVoltage + "V battery.");
                if (!HasConnection(blueprint, component.Part.instanceId, ConnectionType.ElectricalPower)) report.Add(ValidationSeverity.Error, component.Definition.DisplayName + " is missing a power connection.");
            }
            var motorDemand = parts.Where(pair => pair.Definition.Category == ComponentCategory.Motor).Sum(pair => pair.Definition.MaximumCurrent);
            if (drivers.Any() && motorDemand > drivers.Max(pair => pair.Definition.MaximumCurrent)) report.Add(ValidationSeverity.Error, "Motor current exceeds the connected motor driver's rating.");
        }

        private static void EvaluateMechanics(List<ResolvedComponent> parts, ValidationReport report)
        {
            var wheels = parts.Where(pair => pair.Definition.Category == ComponentCategory.Wheel).ToList();
            var motors = parts.Where(pair => pair.Definition.Category == ComponentCategory.Motor).ToList();
            var driveWheels = Mathf.Min(wheels.Count, motors.Count);
            report.Statistics.TorqueNm = motors.Sum(pair => pair.Definition.TorqueNm);
            if (wheels.Count < 2) report.Add(ValidationSeverity.Error, "At least two wheels or tracks are required for a drive robot.");
            if (motors.Count < 2) report.Add(ValidationSeverity.Warning, "Two drive motors improve steering control.");
            if (driveWheels > 0)
            {
                var radius = wheels.Average(pair => pair.Definition.DimensionsMetres.y) * 0.5f;
                var averageRpm = motors.Average(pair => pair.Definition.Rpm);
                report.Statistics.TopSpeedMetresPerSecond = 2f * Mathf.PI * radius * averageRpm / 60f;
            }
            var wheelSpread = wheels.Count > 1 ? wheels.Max(pair => pair.Part.position.x) - wheels.Min(pair => pair.Part.position.x) : 0f;
            report.Statistics.Stability = Mathf.Clamp01((wheelSpread + 0.2f) / (report.Statistics.CentreOfMass.y + 0.5f));
            if (report.Statistics.Stability < 0.55f) report.Add(ValidationSeverity.Warning, "The centre of mass is high relative to the wheel base; this robot may tip.");
            if (report.Statistics.MassKg > 20) report.Add(ValidationSeverity.Warning, "This robot exceeds the 20kg starter-arena weight limit.");
        }
    }
}
