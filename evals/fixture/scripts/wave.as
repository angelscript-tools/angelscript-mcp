#include "combat"

class WaveSpawner
{
    int wave = 0;
    Weapon weapon;

    void Start()
    {
        wave = 1;
        SpawnWave(3);
    }

    void SpawnWave(int count)
    {
        for (int i = 0; i < count; i++)
        {
            Enemy@ enemy = Game::SpawnEnemy("grunt", Vec2(i * 2.0f, 0.0f));
            if (enemy !is null)
                weapon.Strike(enemy, Difficulty::Normal);
        }
        Game::Log("wave " + wave + " started");
    }
}
