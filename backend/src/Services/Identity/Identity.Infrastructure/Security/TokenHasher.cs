using System.Security.Cryptography;
using System.Text;

namespace eClinic.Identity.Infrastructure.Security;

public static class TokenHasher
{
    public static string ComputeSha256(string plainTextToken)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(plainTextToken);
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(plainTextToken));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
