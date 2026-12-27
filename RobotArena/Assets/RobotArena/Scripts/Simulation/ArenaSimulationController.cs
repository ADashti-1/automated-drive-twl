using RobotArena.Builder;
using UnityEngine;

namespace RobotArena.Simulation
{
    public sealed class ArenaSimulationController : MonoBehaviour
    {
        private RobotBuilderController builder;
        private Rigidbody body;
        private bool running;
        public void Initialise(RobotBuilderController robotBuilder) => builder = robotBuilder;
        public void ToggleSimulation()
        {
            running = !running;
            if (running && body == null) BuildPhysicalRobot();
        }
        private void BuildPhysicalRobot()
        {
            var chassis = GameObject.CreatePrimitive(PrimitiveType.Cube);
            chassis.name = "Simulation Robot Body";
            chassis.transform.position = new Vector3(0, 1, 0);
            chassis.transform.localScale = new Vector3(1.8f, 0.3f, 1.2f);
            body = chassis.AddComponent<Rigidbody>();
            body.mass = Mathf.Max(1, builder.Report.Statistics.MassKg);
        }
        private void FixedUpdate()
        {
            if (!running || body == null || !builder.Report.IsCompatible) return;
            var force = builder.Report.Statistics.TorqueNm * 12f;
            body.AddForce(Vector3.forward * force * Time.fixedDeltaTime, ForceMode.Force);
            body.AddTorque(Vector3.up * Mathf.Sin(Time.time * 1.4f) * force * 0.03f, ForceMode.Force);
        }
    }
}
