using System.Collections.Generic;
using RobotArena.Builder;
using RobotArena.Core;
using RobotArena.Simulation;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace RobotArena.UI
{
    public sealed class RobotArenaBootstrap : MonoBehaviour
    {
        private RobotBuilderController builder;
        private ArenaSimulationController simulation;
        private Text heading;
        private Text detail;
        private Text validation;
        private readonly Color dark = new Color(0.045f, 0.065f, 0.09f);
        private readonly Color panel = new Color(0.09f, 0.13f, 0.18f);
        private readonly Color accent = new Color(0.16f, 0.78f, 0.72f);

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Boot()
        {
            if (FindFirstObjectByType<RobotArenaBootstrap>() == null) new GameObject("Robot Arena").AddComponent<RobotArenaBootstrap>();
        }

        private void Awake()
        {
            BuildWorld();
            var catalog = new ComponentCatalog();
            var repository = new PlayerPrefsBlueprintRepository();
            var blueprint = repository.Load() ?? StarterBlueprint();
            builder = new GameObject("Robot Builder").AddComponent<RobotBuilderController>();
            builder.Initialise(catalog, blueprint);
            builder.Changed += UpdateValidation;
            simulation = gameObject.AddComponent<ArenaSimulationController>();
            simulation.Initialise(builder);
            BuildUi(catalog);
            UpdateValidation(builder.Report);
            ShowPage("HOME");
        }

        private RobotBlueprint StarterBlueprint()
        {
            var blueprint = new RobotBlueprint { displayName = "Workshop Robot" };
            blueprint.components.Add(new BlueprintComponent { instanceId = "chassis-0", componentId = "chassis-basic", position = new Vector3(0, 0.5f, 0) });
            return blueprint;
        }

        private void BuildWorld()
        {
            var cameraObject = new GameObject("Builder Camera");
            cameraObject.tag = "MainCamera";
            cameraObject.transform.position = new Vector3(4.8f, 3.8f, -6f);
            cameraObject.transform.LookAt(new Vector3(0, 0.5f, 0));
            cameraObject.AddComponent<Camera>().backgroundColor = dark;
            var light = new GameObject("Arena Light").AddComponent<Light>();
            light.type = LightType.Directional;
            light.transform.rotation = Quaternion.Euler(48, -30, 0);
            light.intensity = 1.2f;
            var floor = GameObject.CreatePrimitive(PrimitiveType.Plane);
            floor.name = "Test Arena Floor";
            floor.transform.localScale = new Vector3(2.5f, 1, 2.5f);
            floor.GetComponent<Renderer>().material.color = new Color(0.12f, 0.16f, 0.2f);
        }

        private void BuildUi(ComponentCatalog catalog)
        {
            var canvas = new GameObject("Game UI", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            canvas.GetComponent<Canvas>().renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.GetComponent<CanvasScaler>().uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            canvas.GetComponent<CanvasScaler>().referenceResolution = new Vector2(1080, 1920);
            var eventSystem = new GameObject("Input System", typeof(EventSystem), typeof(InputSystemUIInputModule));
            eventSystem.GetComponent<InputSystemUIInputModule>().AssignDefaultActions();
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var root = Panel(canvas.transform, new Vector2(0, 0), new Vector2(1, 1), dark);
            var nav = Panel(root.transform, new Vector2(0, 0.92f), new Vector2(1, 1), panel);
            foreach (var page in new[] { "HOME", "BUILD", "ARENA", "DISCOVER", "PROFILE" }) AddButton(nav.transform, page, () => ShowPage(page), font);
            heading = Label(root.transform, "", 38, FontStyle.Bold, new Vector2(0.04f, 0.84f), new Vector2(0.96f, 0.91f), Color.white, font);
            detail = Label(root.transform, "", 20, FontStyle.Normal, new Vector2(0.04f, 0.61f), new Vector2(0.96f, 0.83f), new Color(0.78f, 0.84f, 0.9f), font);
            validation = Label(root.transform, "", 18, FontStyle.Normal, new Vector2(0.04f, 0.39f), new Vector2(0.96f, 0.60f), Color.white, font);
            var tools = Panel(root.transform, new Vector2(0.03f, 0.05f), new Vector2(0.97f, 0.36f), panel);
            var toolLayout = tools.AddComponent<GridLayoutGroup>();
            toolLayout.constraint = GridLayoutGroup.Constraint.FixedColumnCount;
            toolLayout.constraintCount = 4;
            toolLayout.cellSize = new Vector2(210, 58);
            toolLayout.spacing = new Vector2(12, 10);
            toolLayout.padding = new RectOffset(12, 12, 12, 12);
            foreach (var component in new[] { "chassis-basic", "wheel-large", "motor-dc-torque", "battery-12v", "driver-25a", "processor-core", "weapon-pusher" })
            {
                var definition = catalog.Get(component);
                AddButton(tools.transform, definition.DisplayName, () => builder.AddComponent(component), font);
            }
            AddButton(tools.transform, "Remove", builder.RemoveLastComponent, font);
            AddButton(tools.transform, "Save", builder.Save, font);
            AddButton(tools.transform, "Test", () => { ShowPage("ARENA"); simulation.ToggleSimulation(); }, font);
        }

        private void ShowPage(string page)
        {
            heading.text = page == "BUILD" ? "ROBOT BUILDER" : "ROBOT ARENA  /  " + page;
            switch (page)
            {
                case "HOME": detail.text = "Offline workshop ready. Build a real machine, validate its engineering, and test its physics."; break;
                case "BUILD": detail.text = "Add components from the workbench below. Every change recalculates physical and electrical compatibility."; break;
                case "ARENA": detail.text = "Local test arena. Test applies calculated torque only when validation has no hard errors."; break;
                case "DISCOVER": detail.text = "Online discovery is not configured in this offline build. Firebase publishing is intentionally unavailable."; break;
                default: detail.text = "Local profile: blueprints are saved on this device. Accounts and rankings require Firebase configuration."; break;
            }
        }

        private void UpdateValidation(ValidationReport report)
        {
            var status = report.IsCompatible ? "READY" : "NEEDS WORK";
            validation.text = status + "  |  " + report.Statistics.ComponentCount + " parts  |  " + report.Statistics.MassKg.ToString("0.0") + " kg  |  " + report.Statistics.CurrentAmps.ToString("0.0") + " A  |  " + report.Statistics.TopSpeedMetresPerSecond.ToString("0.0") + " m/s\n";
            foreach (var issue in report.Issues) validation.text += issue.Severity.ToString().ToUpper() + ": " + issue.Message + "\n";
        }

        private GameObject Panel(Transform parent, Vector2 min, Vector2 max, Color color)
        {
            var go = new GameObject("Panel", typeof(Image));
            go.transform.SetParent(parent, false);
            var rect = go.GetComponent<RectTransform>(); rect.anchorMin = min; rect.anchorMax = max; rect.offsetMin = Vector2.zero; rect.offsetMax = Vector2.zero;
            go.GetComponent<Image>().color = color;
            return go;
        }
        private Text Label(Transform parent, string text, int size, FontStyle style, Vector2 min, Vector2 max, Color color, Font font)
        {
            var go = new GameObject("Label", typeof(Text)); go.transform.SetParent(parent, false);
            var rect = go.GetComponent<RectTransform>(); rect.anchorMin = min; rect.anchorMax = max; rect.offsetMin = Vector2.zero; rect.offsetMax = Vector2.zero;
            var label = go.GetComponent<Text>(); label.font = font; label.text = text; label.fontSize = size; label.fontStyle = style; label.color = color; label.alignment = TextAnchor.UpperLeft; label.horizontalOverflow = HorizontalWrapMode.Wrap; label.verticalOverflow = VerticalWrapMode.Overflow;
            return label;
        }
        private void AddButton(Transform parent, string text, UnityEngine.Events.UnityAction action, Font font)
        {
            var go = new GameObject(text, typeof(Image), typeof(Button), typeof(LayoutElement)); go.transform.SetParent(parent, false);
            go.GetComponent<Image>().color = accent;
            var layout = go.GetComponent<LayoutElement>(); layout.preferredWidth = 145; layout.preferredHeight = 54;
            var label = Label(go.transform, text, 17, FontStyle.Bold, Vector2.zero, Vector2.one, dark, font); label.alignment = TextAnchor.MiddleCenter;
            go.GetComponent<Button>().onClick.AddListener(action);
            if (parent.GetComponent<HorizontalLayoutGroup>() == null && parent.GetComponent<GridLayoutGroup>() == null) parent.gameObject.AddComponent<HorizontalLayoutGroup>().spacing = 10;
        }
    }
}
