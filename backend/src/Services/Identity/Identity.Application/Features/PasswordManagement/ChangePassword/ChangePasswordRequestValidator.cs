using eClinic.Identity.Contracts.Requests;
using FluentValidation;

namespace eClinic.Identity.Application.Features.PasswordManagement.ChangePassword;

public sealed class ChangePasswordRequestValidator : AbstractValidator<ChangePasswordRequest>
{
    public ChangePasswordRequestValidator()
    {
        RuleFor(x => x.CurrentPassword).NotEmpty();
        RuleFor(x => x.NewPassword)
            .NotEmpty()
            .MinimumLength(8)
            .NotEqual(x => x.CurrentPassword).WithMessage("New password must differ from current password.")
            .Matches("[A-Z]").WithMessage("Password must contain an uppercase character.")
            .Matches("[a-z]").WithMessage("Password must contain a lowercase character.")
            .Matches("[0-9]").WithMessage("Password must contain a digit.");
    }
}
