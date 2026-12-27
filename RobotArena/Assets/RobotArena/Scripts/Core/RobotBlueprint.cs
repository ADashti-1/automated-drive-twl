using System;
using System.Collections.Generic;
using UnityEngine;

namespace RobotArena.Core
{
    [Serializable]
    public sealed class BlueprintComponent
    {
        public string instanceId;
        public string componentId;
        public Vector3 position;
        public Vector3 rotation;
    }

    [Serializable]
    public sealed class BlueprintConnection
    {
        public string fromInstanceId;
        public string toInstanceId;
        public ConnectionType type;
    }

    [Serializable]
    public sealed class RobotBlueprint
    {
        public const int CurrentVersion = 1;
        public int version = CurrentVersion;
        public string id = Guid.NewGuid().ToString("N");
        public string displayName = "Workshop Robot";
        public List<BlueprintComponent> components = new List<BlueprintComponent>();
        public List<BlueprintConnection> connections = new List<BlueprintConnection>();
    }

    public interface IBlueprintRepository
    {
        void Save(RobotBlueprint blueprint);
        RobotBlueprint Load();
    }

    public sealed class PlayerPrefsBlueprintRepository : IBlueprintRepository
    {
        private const string StorageKey = "robot-arena.blueprint.v1";
        public void Save(RobotBlueprint blueprint) => PlayerPrefs.SetString(StorageKey, JsonUtility.ToJson(blueprint));
        public RobotBlueprint Load()
        {
            if (!PlayerPrefs.HasKey(StorageKey)) return null;
            var blueprint = JsonUtility.FromJson<RobotBlueprint>(PlayerPrefs.GetString(StorageKey));
            return blueprint != null && blueprint.version == RobotBlueprint.CurrentVersion ? blueprint : null;
        }
    }

    public interface IOnlineRobotRepository { }
    public interface ILocalMultiplayerService { }
}
