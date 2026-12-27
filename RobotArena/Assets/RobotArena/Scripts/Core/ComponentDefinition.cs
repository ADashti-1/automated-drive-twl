using System;
using System.Collections.Generic;
using UnityEngine;

namespace RobotArena.Core
{
    public enum ComponentCategory { Chassis, Structural, Wheel, Motor, Battery, Electronics, Sensor, Weapon }
    public enum ConnectionType { Structural, Rotational, ElectricalPower, Data }

    [Serializable]
    public sealed class ComponentData
    {
        public string id;
        public string name;
        public string category;
        public float mass;
        public int cost;
        public float sizeX;
        public float sizeY;
        public float sizeZ;
        public float strength;
        public float maxVoltage;
        public float maxCurrent;
        public float rpm;
        public float torque;
        public float batteryWh;
        public float batteryVoltage;
        public float batteryAmps;

        public ComponentDefinition ToDefinition()
        {
            var definition = ScriptableObject.CreateInstance<ComponentDefinition>();
            definition.Id = id;
            definition.DisplayName = name;
            definition.Category = (ComponentCategory)Enum.Parse(typeof(ComponentCategory), category, true);
            definition.MassKg = mass;
            definition.Cost = cost;
            definition.DimensionsMetres = new Vector3(sizeX, sizeY, sizeZ);
            definition.Strength = strength;
            definition.MaximumVoltage = maxVoltage;
            definition.MaximumCurrent = maxCurrent;
            definition.Rpm = rpm;
            definition.TorqueNm = torque;
            definition.BatteryWattHours = batteryWh;
            definition.BatteryVoltage = batteryVoltage;
            definition.BatteryContinuousAmps = batteryAmps;
            return definition;
        }
    }

    [Serializable]
    public sealed class ComponentLibraryData
    {
        public int version;
        public ComponentData[] components;
    }

    [CreateAssetMenu(menuName = "Robot Arena/Component Definition")]
    public sealed class ComponentDefinition : ScriptableObject
    {
        public string Id;
        public string DisplayName;
        public ComponentCategory Category;
        public float MassKg;
        public int Cost;
        public Vector3 DimensionsMetres;
        public float Strength;
        public float MaximumVoltage;
        public float MaximumCurrent;
        public float Rpm;
        public float TorqueNm;
        public float BatteryWattHours;
        public float BatteryVoltage;
        public float BatteryContinuousAmps;

        public bool RequiresPower => Category == ComponentCategory.Motor || Category == ComponentCategory.Sensor || Category == ComponentCategory.Electronics || (Category == ComponentCategory.Weapon && MaximumVoltage > 0);
    }

    public sealed class ComponentCatalog
    {
        private readonly Dictionary<string, ComponentDefinition> definitions = new Dictionary<string, ComponentDefinition>();
        public IEnumerable<ComponentDefinition> All => definitions.Values;

        public ComponentCatalog()
        {
            var asset = Resources.Load<TextAsset>("component-library");
            if (asset == null) throw new InvalidOperationException("Missing Resources/component-library.json.");
            var library = JsonUtility.FromJson<ComponentLibraryData>(asset.text);
            if (library?.components == null || library.components.Length < 20) throw new InvalidOperationException("Component library is incomplete.");
            foreach (var data in library.components) definitions.Add(data.id, data.ToDefinition());
        }

        public ComponentDefinition Get(string id) => definitions.TryGetValue(id, out var definition) ? definition : null;
    }
}
