#include "wave"

WaveSpawner spawner;

void main()
{
    spawner.Start();
}

void OnTick()
{
    if (Game::EnemyCount() == 0)
        spawner.SpawnWave(5);
}
