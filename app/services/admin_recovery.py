"""Send one-time admin password-reset codes through the configured SMTP server."""
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.config import Settings

logger = logging.getLogger(__name__)


class AdminRecoveryEmailError(Exception):
    """Raised when password-recovery email is not configured or cannot be delivered."""


def recovery_email_configured(settings: Settings) -> bool:
    return bool(
        settings.admin_recovery_email
        and settings.admin_secret
        and settings.admin_smtp_host
        and settings.admin_smtp_from_email
        and bool(settings.admin_smtp_username) == bool(settings.admin_smtp_password)
    )


def send_password_reset_email(settings: Settings, code: str) -> None:
    if not recovery_email_configured(settings):
        raise AdminRecoveryEmailError("Admin password recovery email is not configured.")
    if len(code) != 6 or not code.isascii() or not code.isdigit():
        raise AdminRecoveryEmailError("The password reset code is invalid.")
    if any(
        "\r" in value or "\n" in value
        for value in (settings.admin_recovery_email, settings.admin_smtp_from_email)
    ):
        raise AdminRecoveryEmailError("The configured recovery email address is invalid.")
    local_smtp_hosts = {"localhost", "127.0.0.1", "::1"}
    if (
        not settings.admin_smtp_starttls
        and settings.admin_smtp_host.casefold() not in local_smtp_hosts
    ):
        raise AdminRecoveryEmailError("STARTTLS is required for non-local SMTP servers.")
    if not settings.admin_smtp_starttls and settings.admin_smtp_username:
        raise AdminRecoveryEmailError("SMTP authentication requires STARTTLS.")

    message = EmailMessage()
    message["Subject"] = "EVSU-OC admin password reset code"
    message["From"] = settings.admin_smtp_from_email
    message["To"] = settings.admin_recovery_email
    message.set_content(
        "A password reset was requested for the EVSU-OC Campus Navigator admin page.\n\n"
        f"Your 6-digit verification code is: {code}\n\n"
        "This code expires in 10 minutes and can be used once. "
        "Do not share it with anyone.\n\n"
        "If you did not request this, you can ignore this email."
    )

    try:
        with smtplib.SMTP(
            settings.admin_smtp_host, settings.admin_smtp_port, timeout=10
        ) as server:
            server.ehlo()
            if settings.admin_smtp_starttls:
                server.starttls(context=ssl.create_default_context())
                server.ehlo()
            if settings.admin_smtp_username:
                server.login(settings.admin_smtp_username, settings.admin_smtp_password)
            refused = server.send_message(message)
            if refused:
                raise smtplib.SMTPRecipientsRefused(refused)
    except (OSError, smtplib.SMTPException) as exc:
        logger.warning(
            "Admin password reset email delivery failed (%s)", type(exc).__name__
        )
        raise AdminRecoveryEmailError(
            "Could not send the password reset email. Try again later."
        ) from exc
