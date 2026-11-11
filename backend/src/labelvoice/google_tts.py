"""Optional server-side Google Cloud Text-to-Speech integration."""

import base64
import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


MAX_TEXT_BYTES = 4500
MAX_AUDIO_BYTES = 8 * 1024 * 1024
TTS_ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize"
TTS_SCOPE = "https://www.googleapis.com/auth/cloud-platform"


class SpeechNotConfigured(Exception):
    pass


class SpeechRateLimited(Exception):
    pass


class SpeechUpstreamUnavailable(Exception):
    pass


def synthesize_vietnamese(text: str, *, api_key: str | None = None, timeout: int = 20) -> bytes:
    if os.environ.get("LABELVOICE_GOOGLE_TTS_ENABLED", "false").strip().lower() != "true":
        raise SpeechNotConfigured
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Speech text is empty")
    if len(text.encode("utf-8")) > MAX_TEXT_BYTES:
        raise ValueError("Speech text is too long")

    credentials = None
    try:
        if api_key:
            # AWS supplies a server-only key from Secrets Manager. Local usage
            # continues to use Application Default Credentials.
            if not isinstance(api_key, str) or not api_key.strip():
                raise SpeechNotConfigured
        else:
            credentials = _default_credentials()
    except SpeechNotConfigured:
        raise
    except Exception as error:
        raise SpeechNotConfigured from error

    payload = json.dumps({
        "input": {"text": text.strip()},
        "voice": {"languageCode": "vi-VN", "name": "vi-VN-Neural2-A"},
        "audioConfig": {"audioEncoding": "MP3", "speakingRate": 1.0},
    }, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    headers = {"Content-Type": "application/json; charset=utf-8", "Accept": "application/json"}
    if api_key:
        headers["x-goog-api-key"] = api_key.strip()
    else:
        headers["Authorization"] = f"Bearer {credentials.token}"
        quota_project = getattr(credentials, "quota_project_id", None)
        if quota_project:
            headers["x-goog-user-project"] = quota_project
    request = Request(TTS_ENDPOINT, data=payload, headers=headers, method="POST")
    try:
        with urlopen(request, timeout=timeout) as response:
            body = response.read(MAX_AUDIO_BYTES + 1)
    except HTTPError as error:
        if error.code == 429:
            raise SpeechRateLimited from error
        raise SpeechUpstreamUnavailable from error
    except (URLError, TimeoutError, OSError) as error:
        raise SpeechUpstreamUnavailable from error

    if len(body) > MAX_AUDIO_BYTES:
        raise SpeechUpstreamUnavailable
    try:
        result = json.loads(body)
        audio = base64.b64decode(result["audioContent"], validate=True)
    except (UnicodeDecodeError, json.JSONDecodeError, KeyError, TypeError, ValueError) as error:
        raise SpeechUpstreamUnavailable from error
    if not audio or len(audio) > MAX_AUDIO_BYTES:
        raise SpeechUpstreamUnavailable
    return audio


def _default_credentials():
    try:
        import google.auth
        from google.auth.transport.requests import Request as AuthRequest

        credentials, _project_id = google.auth.default(scopes=[TTS_SCOPE])
        if not credentials.valid:
            credentials.refresh(AuthRequest())
        if not credentials.token:
            raise SpeechNotConfigured
        return credentials
    except SpeechNotConfigured:
        raise
    except Exception as error:
        raise SpeechNotConfigured from error
