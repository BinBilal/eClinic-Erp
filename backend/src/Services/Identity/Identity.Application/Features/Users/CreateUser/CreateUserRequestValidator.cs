using eClinic.Identity.Contracts.Requests;
using FluentValidation;

namespace eClinic.Identity.Application.Features.Users.CreateUser;

public sealed class CreateUserRequestValidator : AbstractValidator<CreateUserRequest>
{
    public CreateUserRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.FullName).NotEmpty().MinimumLength(2).MaximumLength(160);
        RuleFor(x => x.Password)
            .NotEmpty()
            .MinimumLength(8)
            .Matches("[A-Z]").WithMessage("Password must contain an uppercase character.")
            .Matches("[a-z]").WithMessage("Password must contain a lowercase character.")
            .Matches("[0-9]").WithMessage("Password must contain a digit.");
        RuleFor(x => x.Roles).NotEmpty();
    }
}
