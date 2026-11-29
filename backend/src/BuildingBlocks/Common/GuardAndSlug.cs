using System.Text.RegularExpressions;

namespace eClinic.Common;

public static class Guard
{
    public static string AgainstNullOrWhiteSpace(string? value, string paramName)
    {
        if (string.IsNullOrWhiteSpace(value))
            throw new ArgumentException($"{paramName} cannot be empty.", paramName);
        return value.Trim();
    }

    public static Guid AgainstEmptyGuid(Guid value, string paramName)
    {
        if (value == Guid.Empty)
            throw new ArgumentException($"{paramName} cannot be empty.", paramName);
        return value;
    }
}

public static partial class SlugGenerator
{
    public static string ToSlug(string input)
    {
        var cleaned = NonAlphanumericRegex().Replace(input.Trim().ToLowerInvariant(), "-");
        return cleaned.Trim('-');
    }

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NonAlphanumericRegex();
}
