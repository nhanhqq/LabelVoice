"""Opt-in, bounded Open Food Facts v3 lookup adapter.

Disabled unless the operator explicitly enables it and supplies a real contact
email. No requests happen during import or when the feature is disabled.
"""

import base64
from copy import deepcopy
import json
import os
import re
import threading
import time
from collections import OrderedDict, deque
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, quote, urlparse
from urllib.request import Request, urlopen

from labelvoice.evidence import Candidate, EvidenceState, SourceKind, resolve_field
from labelvoice.reviewed import LAVIE_GTIN, reviewed_fields_for


FIELDS = (
    "code,product_name,product_name_vi,ingredients_text,ingredients_text_vi,"
    "allergens,allergens_tags,traces,traces_tags,nutriments,last_modified_t,"
    "brands,quantity,packaging,countries,categories_tags"
)
MAX_RESPONSE_BYTES = 1_048_576
MAX_CACHE_ITEMS = 500
PLAIN_WATER_TAGS = {"en:natural-mineral-waters", "en:non-carbonated-waters", "en:spring-waters"}
ALLERGEN_TAG_LABELS = {
    "en:milk": "sữa",
    "en:eggs": "trứng",
    "en:fish": "cá",
    "en:crustaceans": "giáp xác (tôm, cua)",
    "en:molluscs": "động vật thân mềm (mực, sò, nghêu)",
    "en:peanuts": "đậu phộng (lạc)",
    "en:nuts": "các loại hạt cây",
    "en:soybeans": "đậu nành",
    "en:gluten": "ngũ cốc chứa gluten",
    "en:sesame-seeds": "mè (vừng)",
    "en:celery": "cần tây",
    "en:mustard": "mù tạt",
    "en:lupin": "đậu lupin",
    "en:sulphur-dioxide-and-sulphites": "sulfit",
}
NO_ALLERGEN_VALUES = {"0", "none", "en:none", "no allergens", "allergens-free"}


def _reject_json_constant(value: str):
    raise ValueError(f"invalid JSON numeric constant: {value}")


@dataclass(frozen=True)
class OFFConfig:
    enabled: bool
    contact_email: str | None = None
    base_url: str = "https://world.openfoodfacts.net"
    timeout_seconds: float = 2.5
    max_per_minute: int = 10
    max_per_day: int = 500
    cache_ttl_seconds: int = 7 * 24 * 3600
    negative_ttl_seconds: int = 6 * 3600

    def __post_init__(self):
        if self.enabled:
            if not re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+", self.contact_email or ""):
                raise ValueError("An enabled OFF client requires a real contact email")
            parsed = urlparse(self.base_url)
            if (parsed.scheme != "https" or parsed.hostname not in {
                    "world.openfoodfacts.net", "world.openfoodfacts.org"
                } or parsed.path not in {"", "/"} or parsed.username or parsed.password
                    or parsed.query or parsed.fragment):
                raise ValueError("OFF base URL must be an official HTTPS host without URL credentials or path")
            if self.timeout_seconds <= 0 or self.max_per_minute <= 0 or self.max_per_day <= 0:
                raise ValueError("OFF timeout and request limits must be positive")
            if self.cache_ttl_seconds < 0 or self.negative_ttl_seconds < 0:
                raise ValueError("OFF cache TTL values cannot be negative")

    @classmethod
    def from_env(cls) -> "OFFConfig":
        enabled = os.environ.get("LABELVOICE_OFF_ENABLED", "false").strip().lower() == "true"
        email = os.environ.get("LABELVOICE_OFF_CONTACT_EMAIL", "").strip()
        base_url = os.environ.get("LABELVOICE_OFF_BASE_URL", "https://world.openfoodfacts.net").rstrip("/")
        if not enabled:
            return cls(False)
        if not re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+", email):
            raise ValueError("OFF is enabled but LABELVOICE_OFF_CONTACT_EMAIL is missing or invalid")
        parsed = urlparse(base_url)
        if parsed.scheme != "https" or parsed.hostname not in {
            "world.openfoodfacts.net", "world.openfoodfacts.org"
        }:
            raise ValueError("OFF base URL must be the official HTTPS staging or production host")
        return cls(True, email, base_url)


@dataclass(frozen=True)
class HTTPResult:
    status: int
    headers: dict[str, str]
    body: bytes


@dataclass(frozen=True)
class LookupResult:
    outcome: str
    product: dict | None = None
    retry_after: int | None = None


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _preferred_text(*values) -> str | None:
    for value in values:
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _field(
    value,
    ref: str,
    observed_at: str | None,
    other_candidates: list[Candidate] | None = None,
    value_state: EvidenceState = EvidenceState.PRESENT,
) -> dict:
    if isinstance(value, str):
        value = value.strip()
    present = value is not None and value != "" and value != {} and value != []
    source_candidate = Candidate(
        value if present else None,
        value_state if present else EvidenceState.UNKNOWN,
        ref,
        SourceKind.OFF,
        observed_at,
    )
    return resolve_field([*(other_candidates or []), source_candidate]).as_dict()


def _allergen_text(product: dict, key: str) -> str | None:
    """Prefer readable taxonomy labels while preserving unfamiliar source text."""
    tags = product.get(f"{key}_tags")
    if isinstance(tags, list):
        declared = [tag for tag in tags if isinstance(tag, str) and tag and tag not in NO_ALLERGEN_VALUES]
        if declared and all(tag in ALLERGEN_TAG_LABELS for tag in declared):
            return ", ".join(dict.fromkeys(ALLERGEN_TAG_LABELS[tag] for tag in declared))
    raw = _preferred_text(product.get(key))
    if raw and raw.casefold() not in NO_ALLERGEN_VALUES:
        return raw
    return None


def normalize_off_product(
    gtin: str,
    product: dict,
    fetched_at: str | None = None,
    reviewed_fields: dict[str, list[Candidate]] | None = None,
) -> dict:
    if not isinstance(product, dict) or product.get("code") != gtin:
        raise ValueError("OFF product payload is missing or has a mismatched barcode")
    fetched_at = fetched_at or _utc_now()
    modified = product.get("last_modified_t")
    try:
        observed_at = datetime.fromtimestamp(int(modified), timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    except (TypeError, ValueError, OverflowError, OSError):
        observed_at = None
    ref = f"off:{gtin}:{modified}" if modified is not None else f"off:{gtin}:unknown-version"
    name = _preferred_text(product.get("product_name_vi"), product.get("product_name"))
    ingredients = _preferred_text(product.get("ingredients_text_vi"), product.get("ingredients_text"))
    allergens = _allergen_text(product, "allergens")
    traces = _allergen_text(product, "traces")
    nutrition = product.get("nutriments")
    brands = _preferred_text(product.get("brands"))
    quantity = _preferred_text(product.get("quantity"))
    packaging = _preferred_text(product.get("packaging"))
    countries = _preferred_text(product.get("countries"))
    if not isinstance(nutrition, dict) or not nutrition:
        nutrition = None
    elif gtin == LAVIE_GTIN:
        # The exact-code manufacturer label lists sodium. Do not present OFF's zero values as measured amounts.
        nutrition = {
            key: value for key, value in nutrition.items()
            if not (key.split("_", 1)[0] in {"sodium", "salt"} and value == 0)
        }
    reviewed_fields = reviewed_fields or {}
    categories = product.get("categories_tags")
    # Only use specific water categories. A general beverage or water tag can also cover flavored drinks.
    food_group = None
    if isinstance(categories, list):
        tags = {tag for tag in categories if isinstance(tag, str)}
        flavored = any("flavoured" in tag or "flavored" in tag or "sweetened-" in tag for tag in tags)
        if tags & PLAIN_WATER_TAGS and not flavored:
            food_group = "plain_water"
        elif "en:canned-fishes" in tags:
            food_group = "canned_fish"
        elif "en:canned-legumes" in tags:
            food_group = "canned_legumes"
        elif "en:milks" in tags and tags & {"en:uht-milks", "en:pasteurized-milks", "en:fresh-milks"} and not flavored:
            food_group = "milk"
    return {
        "schema_version": "3.0",
        "gtin": gtin,
        "revision": 0,
        "resolver_version": "local-off-0.1.0",
        "data_mode": "open_food_facts",
        "fields": {
            "name": _field(name, ref, observed_at, reviewed_fields.get("name")),
            "ingredients_text": _field(ingredients, ref, observed_at, reviewed_fields.get("ingredients_text")),
            "allergens": _field(allergens, ref, observed_at, reviewed_fields.get("allergens")),
            "may_contain_allergens": _field(
                traces, ref, observed_at, reviewed_fields.get("may_contain_allergens"),
                EvidenceState.MAY_CONTAIN,
            ),
            "nutrition": _field(nutrition, ref, observed_at, reviewed_fields.get("nutrition")),
            "food_group": _field(food_group, ref, observed_at, reviewed_fields.get("food_group")),
            "serving_suggestion": resolve_field(reviewed_fields.get("serving_suggestion", [])).as_dict(),
            "brands": _field(brands, ref, observed_at, reviewed_fields.get("brands")),
            "quantity": _field(quantity, ref, observed_at, reviewed_fields.get("quantity")),
            "packaging": _field(packaging, ref, observed_at, reviewed_fields.get("packaging")),
            "countries": _field(countries, ref, observed_at, reviewed_fields.get("countries")),
        },
        "freshness": {"source_fetched_at": fetched_at, "stale": False},
        "source_license": "Open Food Facts ODbL; review attribution and share-alike obligations",
        "display_claims_are_not_safety_assurance": True,
    }


class OpenFoodFactsClient:
    """Single-process cache + upstream limiter; all controls fail closed."""

    def __init__(self, config: OFFConfig, fetcher=None, clock=None):
        self.config = config
        self._fetcher = fetcher or self._fetch
        self._clock = clock or time.monotonic
        self._lock = threading.Lock()
        self._cache: OrderedDict[str, tuple[float, LookupResult]] = OrderedDict()
        self._minute_requests: deque[float] = deque()
        self._day_number: int | None = None
        self._day_requests = 0
        self._blocked_until = 0.0

    @property
    def enabled(self) -> bool:
        return self.config.enabled

    def lookup(self, gtin: str) -> LookupResult:
        if not self.enabled:
            return LookupResult("disabled")
        now = self._clock()
        with self._lock:
            cached = self._cache.get(gtin)
            if cached and cached[0] > now:
                self._cache.move_to_end(gtin)
                return self._copy_result(cached[1])
            if cached:
                del self._cache[gtin]

            # Serialize misses in this small service: re-check after acquiring the
            # lock so simultaneous scans of one barcode produce a single OFF call.
            now = self._clock()
            cached = self._cache.get(gtin)
            if cached and cached[0] > now:
                return self._copy_result(cached[1])
            result = self._lookup_uncached(gtin, now)
            ttl = (self.config.cache_ttl_seconds if result.outcome == "found"
                   else self.config.negative_ttl_seconds if result.outcome == "not_found"
                   else 0)
            if ttl:
                self._cache[gtin] = (self._clock() + ttl, result)
                self._cache.move_to_end(gtin)
                while len(self._cache) > MAX_CACHE_ITEMS:
                    self._cache.popitem(last=False)
            return self._copy_result(result)

    @staticmethod
    def _copy_result(result: LookupResult) -> LookupResult:
        return LookupResult(result.outcome, deepcopy(result.product), result.retry_after)

    def _lookup_uncached(self, gtin: str, now: float) -> LookupResult:
        if now < self._blocked_until:
            return LookupResult("rate_limited", retry_after=max(1, int(self._blocked_until - now)))
        minute_start = now - 60
        while self._minute_requests and self._minute_requests[0] <= minute_start:
            self._minute_requests.popleft()
        day_number = int(now // 86400)
        if self._day_number != day_number:
            self._day_number, self._day_requests = day_number, 0
        if len(self._minute_requests) >= self.config.max_per_minute or self._day_requests >= self.config.max_per_day:
            return LookupResult("rate_limited", retry_after=60 if len(self._minute_requests) >= self.config.max_per_minute else 3600)

        self._minute_requests.append(now)
        self._day_requests += 1
        try:
            response = self._fetcher(gtin)
        except Exception:
            return LookupResult("unavailable")
        if response.status == 404:
            return LookupResult("not_found")
        if response.status == 429:
            retry_after = self._retry_after(response.headers)
            self._blocked_until = self._clock() + retry_after
            return LookupResult("rate_limited", retry_after=retry_after)
        if response.status >= 500 or response.status != 200 or len(response.body) > MAX_RESPONSE_BYTES:
            return LookupResult("unavailable")
        try:
            payload = json.loads(response.body, parse_constant=_reject_json_constant)
            product = payload.get("product") if isinstance(payload, dict) else None
            status = payload.get("status") if isinstance(payload, dict) else None
            if status is not None and status not in ("success", "success_with_errors"):
                return LookupResult("unavailable")
            normalized = normalize_off_product(gtin, product, reviewed_fields=reviewed_fields_for(gtin))
        except (UnicodeDecodeError, json.JSONDecodeError, AttributeError, TypeError, ValueError):
            return LookupResult("unavailable")
        return LookupResult("found", normalized)

    def _fetch(self, gtin: str) -> HTTPResult:
        query = urlencode({"product_type": "food", "cc": "vn", "lc": "vi", "tags_lc": "vi", "fields": FIELDS})
        url = f"{self.config.base_url}/api/v3/product/{quote(gtin, safe='')}?{query}"
        headers = {
            "User-Agent": f"LabelVoice/0.1 ({self.config.contact_email})",
            "Accept": "application/json",
        }
        if self.config.base_url.endswith(".net"):
            headers["Authorization"] = "Basic " + base64.b64encode(b"off:off").decode("ascii")
        request = Request(url, headers=headers, method="GET")
        try:
            with urlopen(request, timeout=self.config.timeout_seconds) as response:
                body = response.read(MAX_RESPONSE_BYTES + 1)
                return HTTPResult(response.status, dict(response.headers.items()), body)
        except HTTPError as error:
            return HTTPResult(error.code, dict(error.headers.items()) if error.headers else {}, b"")
        except (URLError, TimeoutError, OSError):
            raise

    @staticmethod
    def _retry_after(headers: dict[str, str]) -> int:
        value = next((v for k, v in headers.items() if k.lower() == "retry-after"), "")
        try:
            return min(3600, max(1, int(value)))
        except ValueError:
            return 60
