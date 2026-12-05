"""Password reset e-mails over SMTP.

Off unless SMTP_HOST, SMTP_USER, SMTP_PASSWORD and SMTP_FROM are all set. Port 465 uses implicit
TLS. Any other port, 587 by default, uses STARTTLS.
"""
import os
import smtplib
import ssl
from email.message import EmailMessage

HOST = os.getenv("SMTP_HOST", "").strip()
PORT = int(os.getenv("SMTP_PORT", "587"))
USER = os.getenv("SMTP_USER", "").strip()
PASSWORD = os.getenv("SMTP_PASSWORD", "")
SENDER = os.getenv("SMTP_FROM", "").strip()
ENABLED = bool(HOST and USER and PASSWORD and SENDER)


def send(to, subject, text):
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = SENDER, to, subject
    message.set_content(text)
    context = ssl.create_default_context()
    if PORT == 465:
        smtp = smtplib.SMTP_SSL(HOST, PORT, context=context, timeout=20)
    else:
        smtp = smtplib.SMTP(HOST, PORT, timeout=20)
    with smtp:
        if PORT != 465:
            smtp.starttls(context=context)
        smtp.login(USER, PASSWORD)
        smtp.send_message(message)
