"""Deterministic per-field evidence resolution; never equates missing with absent."""

from dataclasses import dataclass
from enum import Enum
from typing import Any


class EvidenceState(str, Enum):
    PRESENT = "PRESENT"
    MAY_CONTAIN = "MAY_CONTAIN"
    EXPLICIT_ABSENCE_CLAIM = "EXPLICIT_ABSENCE_CLAIM"
    UNKNOWN = "UNKNOWN"
    CONFLICT = "CONFLICT"


class SourceKind(str, Enum):
    CURATED = "CURATED"
    OFF = "OFF"
    OCR = "OCR"


@dataclass(frozen=True)
class Candidate:
    value: Any
    state: EvidenceState
    source_ref: str
    source_kind: SourceKind
    observed_at: str | None = None
    package_matches: bool = True


@dataclass(frozen=True)
class ResolvedEvidence:
    value: Any
    state: EvidenceState
    source_refs: tuple[str, ...]
    observed_at: str | None
    warnings: tuple[str, ...]
    alternatives: tuple[dict, ...] = ()

    def as_dict(self) -> dict:
        return {
            "value": self.value,
            "evidence_state": self.state.value,
            "source_refs": list(self.source_refs),
            "observed_at": self.observed_at,
            "warnings": list(self.warnings),
            "alternatives": list(self.alternatives),
        }


_SOURCE_ORDER = {SourceKind.CURATED: 0, SourceKind.OFF: 1, SourceKind.OCR: 2}


def resolve_field(candidates: list[Candidate]) -> ResolvedEvidence:
    """Resolve one field conservatively and retain all supporting provenance.

    UNKNOWN or empty candidates don't erase positive evidence. Distinct values or
    claim states remain a conflict; reviewed data is preferred only after agreement.
    OCR is evidence from an image, not a verified manufacturer claim.
    """
    if not candidates:
        return ResolvedEvidence(None, EvidenceState.UNKNOWN, (), None, ("NO_EVIDENCE",))

    useful = [c for c in candidates if c.state != EvidenceState.UNKNOWN and c.value is not None]
    mismatches = [c for c in candidates if not c.package_matches]
    if not useful:
        refs = tuple(dict.fromkeys(c.source_ref for c in candidates if c.source_ref))
        warnings = ("PACKAGE_VARIANT_MISMATCH",) if mismatches else ("NO_EVIDENCE",)
        return ResolvedEvidence(None, EvidenceState.UNKNOWN, refs, None, warnings,
                                tuple(_alternative(c) for c in candidates))

    # A code may be reused across packaging variants. Any explicit mismatch makes
    # automatic selection unsafe, even if the other source happens to look complete.
    comparable = useful + [c for c in mismatches if c not in useful]
    distinct_claims = {(c.state, _stable_value(c.value)) for c in comparable}
    refs = tuple(dict.fromkeys(c.source_ref for c in comparable if c.source_ref))
    if len(distinct_claims) > 1 or mismatches:
        return ResolvedEvidence(None, EvidenceState.CONFLICT, refs, None,
                                ("CONFLICTING_EVIDENCE",) if len(distinct_claims) > 1
                                else ("PACKAGE_VARIANT_MISMATCH",),
                                tuple(_alternative(c) for c in comparable))

    selected = min(useful, key=lambda c: _SOURCE_ORDER[c.source_kind])
    warnings = ("OCR_UNVERIFIED",) if selected.source_kind == SourceKind.OCR else ()
    return ResolvedEvidence(selected.value, selected.state, refs, selected.observed_at, warnings)


def _stable_value(value: Any) -> str:
    """Create deterministic equality for JSON-like values without coercing units."""
    import json

    try:
        return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    except (TypeError, ValueError):
        return repr(value)


def _alternative(candidate: Candidate) -> dict:
    return {
        "value": candidate.value,
        "evidence_state": candidate.state.value,
        "source_ref": candidate.source_ref,
        "source_kind": candidate.source_kind.value,
        "observed_at": candidate.observed_at,
        "package_matches": candidate.package_matches,
    }
