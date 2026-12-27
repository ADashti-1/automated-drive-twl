using System;
using System.Collections.Generic;
using System.Linq;
using RobotArena.Core;
using UnityEngine;
using UnityEngine.InputSystem;

namespace RobotArena.Builder
{
    public sealed class RobotBuilderController : MonoBehaviour
    {
        public ComponentCatalog Catalog { get; private set; }
        public RobotBlueprint Blueprint { get; private set; }
        public ValidationReport Report { get; private set; }
        public event Action<ValidationReport> Changed;
        private readonly Dictionary<string, GameObject> views = new Dictionary<string, GameObject>();
        private RobotValidationEngine validator;
        private Camera workspaceCamera;

        public void Initialise(ComponentCatalog catalog, RobotBlueprint blueprint)
        {
            Catalog = catalog;
            Blueprint = blueprint;
            validator = new RobotValidationEngine(catalog);
            workspaceCamera = Camera.main;
            RebuildViews();
            Evaluate();
        }

        public void AddComponent(string componentId)
        {
            var definition = Catalog.Get(componentId);
            if (definition == null || Blueprint.components.Count >= 32) return;
            var part = new BlueprintComponent { instanceId = Guid.NewGuid().ToString("N"), componentId = componentId, position = FindSnapPosition(definition) };
            Blueprint.components.Add(part);
            var chassis = Blueprint.components.FirstOrDefault(candidate => Catalog.Get(candidate.componentId)?.Category == ComponentCategory.Chassis && candidate.instanceId != part.instanceId);
            if (chassis != null && definition.Category != ComponentCategory.Chassis) Blueprint.connections.Add(new BlueprintConnection { fromInstanceId = chassis.instanceId, toInstanceId = part.instanceId, type = ConnectionType.Structural });
            AddDefaultElectricalConnections(part, definition);
            CreateView(part, definition);
            Evaluate();
        }

        public void RemoveLastComponent()
        {
            if (!Blueprint.components.Any()) return;
            var part = Blueprint.components.Last();
            Blueprint.components.Remove(part);
            Blueprint.connections.RemoveAll(connection => connection.fromInstanceId == part.instanceId || connection.toInstanceId == part.instanceId);
            if (views.Remove(part.instanceId, out var view)) Destroy(view);
            Evaluate();
        }

        public void Save() => new PlayerPrefsBlueprintRepository().Save(Blueprint);
        public void RebuildViews()
        {
            foreach (var view in views.Values) Destroy(view);
            views.Clear();
            foreach (var part in Blueprint.components) CreateView(part, Catalog.Get(part.componentId));
        }
        public void Evaluate()
        {
            Report = validator.Evaluate(Blueprint);
            Changed?.Invoke(Report);
        }

        private void AddDefaultElectricalConnections(BlueprintComponent part, ComponentDefinition definition)
        {
            if (definition.Category == ComponentCategory.Battery)
            {
                foreach (var existing in Blueprint.components.Where(candidate => candidate.instanceId != part.instanceId && Catalog.Get(candidate.componentId)?.RequiresPower == true))
                    Blueprint.connections.Add(new BlueprintConnection { fromInstanceId = part.instanceId, toInstanceId = existing.instanceId, type = ConnectionType.ElectricalPower });
                return;
            }
            if (!definition.RequiresPower) return;
            var battery = Blueprint.components.FirstOrDefault(candidate => Catalog.Get(candidate.componentId)?.Category == ComponentCategory.Battery);
            if (battery != null) Blueprint.connections.Add(new BlueprintConnection { fromInstanceId = battery.instanceId, toInstanceId = part.instanceId, type = ConnectionType.ElectricalPower });
        }

        private Vector3 FindSnapPosition(ComponentDefinition definition)
        {
            var index = Blueprint.components.Count;
            if (definition.Category == ComponentCategory.Chassis) return new Vector3(0, 0.5f, 0);
            if (definition.Category == ComponentCategory.Wheel)
            {
                var wheelIndex = Blueprint.components.Count(candidate => Catalog.Get(candidate.componentId)?.Category == ComponentCategory.Wheel);
                return new Vector3((wheelIndex % 2 == 0 ? -1f : 1f), 0.38f, wheelIndex < 2 ? 0.55f : -0.55f);
            }
            return new Vector3(((index % 3) - 1) * 0.38f, 0.75f + (index / 3) * 0.15f, 0);
        }

        private void CreateView(BlueprintComponent part, ComponentDefinition definition)
        {
            if (definition == null) return;
            var view = GameObject.CreatePrimitive(definition.Category == ComponentCategory.Wheel ? PrimitiveType.Cylinder : PrimitiveType.Cube);
            view.name = definition.DisplayName;
            view.transform.SetParent(transform, false);
            view.transform.position = part.position;
            view.transform.localScale = definition.Category == ComponentCategory.Wheel ? new Vector3(definition.DimensionsMetres.x, definition.DimensionsMetres.z, definition.DimensionsMetres.y) : definition.DimensionsMetres;
            view.transform.rotation = definition.Category == ComponentCategory.Wheel ? Quaternion.Euler(90, 0, 0) : Quaternion.identity;
            view.GetComponent<Renderer>().material.color = ColourFor(definition.Category);
            views[part.instanceId] = view;
        }

        private static Color ColourFor(ComponentCategory category)
        {
            switch (category)
            {
                case ComponentCategory.Chassis: return new Color(0.18f, 0.52f, 0.75f);
                case ComponentCategory.Wheel: return new Color(0.08f, 0.1f, 0.12f);
                case ComponentCategory.Battery: return new Color(0.9f, 0.65f, 0.1f);
                case ComponentCategory.Motor: return new Color(0.85f, 0.28f, 0.2f);
                case ComponentCategory.Weapon: return new Color(0.72f, 0.2f, 0.42f);
                default: return new Color(0.48f, 0.82f, 0.72f);
            }
        }

        private void Update()
        {
            if (workspaceCamera == null || Pointer.current == null || !Pointer.current.press.wasPressedThisFrame) return;
            var ray = workspaceCamera.ScreenPointToRay(Pointer.current.position.ReadValue());
            if (Physics.Raycast(ray, out var hit) && hit.transform.IsChildOf(transform)) hit.transform.GetComponent<Renderer>().material.color = Color.white;
        }
    }
}
