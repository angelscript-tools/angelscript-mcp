int ComputeDamage(int base, Difficulty level)
{
    if (level == Difficulty::Hard)
        return base / 2;
    return base;
}

class Weapon
{
    int power = 10;

    int Strike(Enemy@ target, Difficulty level)
    {
        int amount = ComputeDamage(power, level);
        target.Damage(amount);
        Game::Log("hit for " + amount);
        return amount;
    }
}
