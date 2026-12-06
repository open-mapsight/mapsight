#!/usr/bin/env python3
"""Reference validator for non-TypeScript producers (Python ETL, CI jobs).

Validates GeoJSON files against the committed schemas/ with python-jsonschema
(Draft 2020-12) plus an independent Python implementation of the Mapsight
vocabulary (x-mapsight-*). Prints findings as JSON lines or a summary.

  python3 scripts/py/validate_schema.py schemas/profiles/mapsight-core.schema.json data.geojson
  python3 scripts/py/validate_schema.py --audit schemas data-dir/

Only the standard library and `jsonschema` (>= 4.18) are needed; no network.
"""
from __future__ import annotations

import ast
import json
import math
import re
import sys
from pathlib import Path

from jsonschema import Draft202012Validator, ValidationError, validators
from referencing import Registry


def _is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _is_obj(v) -> bool:
    return isinstance(v, dict)


def _js_string(v) -> str:
    """String(v) as JavaScript would print an id (only str/int/float reach here)."""
    if isinstance(v, str):
        return v
    if isinstance(v, float) and v.is_integer() and abs(v) < 1e21:
        return str(int(v))
    return repr(v) if isinstance(v, float) else str(v)


# --- Mapsight vocabulary -------------------------------------------------------

def closed_ring(validator, value, ring, schema):
    if value is not True or not isinstance(ring, list) or len(ring) < 2:
        return
    if ring[0] != ring[-1] or type(ring[0]) is not type(ring[-1]):
        yield ValidationError("ring is not closed")


def _twice_area(ring):
    total = 0.0
    for p, q in zip(ring, ring[1:]):
        if not (isinstance(p, list) and isinstance(q, list) and len(p) >= 2 and len(q) >= 2
                and _is_num(p[0]) and _is_num(p[1]) and _is_num(q[0]) and _is_num(q[1])):
            return None
        total += p[0] * q[1] - q[0] * p[1]
    return total


def ring_winding(validator, value, rings, schema):
    if value is not True or not isinstance(rings, list):
        return
    for i, ring in enumerate(rings):
        if not isinstance(ring, list) or len(ring) < 4:
            continue
        area = _twice_area(ring)
        if area is None or area == 0:
            continue
        if (i == 0) != (area > 0):
            yield ValidationError("exterior ring is clockwise" if i == 0 else "hole is counter-clockwise", path=[i])


def id_match(validator, value, feature, schema):
    if value is not True or not _is_obj(feature) or "id" not in feature:
        return
    props = feature.get("properties")
    if not _is_obj(props) or "id" not in props:
        return
    a, b = feature["id"], props["id"]
    same = type(a) is type(b) and a == b
    # JSON numbers: 1 and 1.0 are the same value; bool never equals a number.
    if not same and _is_num(a) and _is_num(b):
        same = a == b
    if not same:
        yield ValidationError("feature.id differs from properties.id")


def unique_feature_ids(validator, value, features, schema):
    if value is not True or not isinstance(features, list):
        return
    first: dict[str, int] = {}
    for i, f in enumerate(features):
        if not _is_obj(f):
            continue
        fid = f.get("id")
        if not (isinstance(fid, str) or _is_num(fid)):
            continue
        key = _js_string(fid)
        if key in first:
            yield ValidationError(f"duplicate id (first used by feature {first[key]})", path=[i, "id"])
        else:
            first[key] = i


def _ecma_pattern(pattern: str) -> str:
    """ECMA-262 `$` (no m flag) only matches at the very end; Python's also matches
    before a trailing newline. Rewrite unescaped `$` outside classes to `\\Z`."""
    out, i, in_class = [], 0, False
    while i < len(pattern):
        c = pattern[i]
        if c == "\\":
            out.append(pattern[i:i + 2]); i += 2; continue
        if c == "[" and not in_class:
            in_class = True
        elif c == "]" and in_class:
            in_class = False
        elif c == "$" and not in_class:
            out.append(r"\Z"); i += 1; continue
        out.append(c); i += 1
    return "".join(out)


_PATTERNS: dict[str, re.Pattern] = {}


def ecma_pattern(validator, patrn, instance, schema):
    if not isinstance(instance, str):
        return
    rx = _PATTERNS.get(patrn)
    if rx is None:
        rx = _PATTERNS[patrn] = re.compile(_ecma_pattern(patrn))
    if not rx.search(instance):
        yield ValidationError(f"{instance!r} does not match {patrn!r}")


VOCABULARY = {
    "x-mapsight-closedRing": closed_ring,
    "x-mapsight-ringWinding": ring_winding,
    "x-mapsight-idMatch": id_match,
    "x-mapsight-uniqueFeatureIds": unique_feature_ids,
    "pattern": ecma_pattern,
}

MapsightValidator = validators.extend(Draft202012Validator, VOCABULARY)


def _no_retrieve(uri: str):
    raise LookupError(f"refusing to retrieve {uri} (offline validator)")


def make_validator(schema: dict):
    Draft202012Validator.check_schema(schema)
    registry = Registry(retrieve=_no_retrieve)
    return MapsightValidator(schema, registry=registry)


# --- rule lookup (same contract as src/validate.ts ruleOfError) ----------------

_REQUIRED = re.compile(r"^(.*) is a required property$")


def rule_of(error: ValidationError) -> str:
    parent = error.schema if isinstance(error.schema, dict) else {}
    kw = error.validator
    r = parent.get(f"x-rule-{kw}")
    if r:
        return r
    if kw == "required":
        m = _REQUIRED.match(error.message)
        if m:
            name = ast.literal_eval(m.group(1))
            member = (parent.get("properties") or {}).get(name) or {}
            r = member.get("x-rule-required") or member.get("x-rule")
            if r:
                return r
    return parent.get("x-rule") or f"unmapped:{kw}"


def findings(validator, doc) -> list[dict]:
    out = []
    for e in validator.iter_errors(doc):
        path = list(e.absolute_path)
        feature = path[1] if len(path) > 1 and path[0] == "features" and isinstance(path[1], int) else None
        out.append({"rule": rule_of(e), "feature": feature, "path": "/" + "/".join(map(str, path)) if path else "", "message": e.message[:200]})
    return out


def keys(found: list[dict]) -> list[str]:
    return sorted({f"{f['rule']}@{'root' if f['feature'] is None else f['feature']}" for f in found})


# --- CLI -----------------------------------------------------------------------

def audit(schema_dir: Path, corpus: Path) -> dict:
    index = json.loads((schema_dir / "index.json").read_text())
    overlay_files = [f for f in index["files"] if f["kind"] == "overlay"]
    detect_files = {f["overlays"][0]: f for f in index["files"] if f["kind"] == "detect"}
    compiled = {f["path"]: make_validator(json.loads((schema_dir / f["path"]).read_text())) for f in overlay_files}
    detectors = {o: make_validator(json.loads((schema_dir / f["path"]).read_text())) for o, f in detect_files.items()}
    result = {}
    for path in sorted(corpus.glob("*.geojson")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        per = {}
        for f in overlay_files:
            overlay = f["overlays"][-1]
            entry = per.setdefault(overlay, {"detect": detectors[overlay].is_valid(doc) if overlay in detectors else True})
            entry[f["level"]] = keys(findings(compiled[f["path"]], doc))
        result[path.name] = per
    return result


def pairs(spec_file: Path) -> list[dict]:
    """[{"schema": path, "doc": path, "id": str}] -> [{"id", "keys", "rules"}]."""
    cache: dict[str, object] = {}
    out = []
    for item in json.loads(spec_file.read_text()):
        v = cache.get(item["schema"])
        if v is None:
            v = cache[item["schema"]] = make_validator(json.loads(Path(item["schema"]).read_text()))
        doc = json.loads(Path(item["doc"]).read_text(encoding="utf-8"))
        found = findings(v, doc)
        out.append({"id": item["id"], "keys": keys(found), "rules": sorted({f["rule"] for f in found})})
    return out


def main(argv: list[str]) -> int:
    if len(argv) == 2 and argv[0] == "--pairs":
        json.dump(pairs(Path(argv[1])), sys.stdout, indent=1)
        sys.stdout.write("\n")
        return 0
    if len(argv) >= 3 and argv[0] == "--audit":
        out = audit(Path(argv[1]), Path(argv[2]))
        json.dump(out, sys.stdout, indent=1, sort_keys=True)
        sys.stdout.write("\n")
        return 0
    if len(argv) < 2:
        print(__doc__, file=sys.stderr)
        return 2
    schema = json.loads(Path(argv[0]).read_text())
    validator = make_validator(schema)
    failed = False
    for name in argv[1:]:
        doc = json.loads(Path(name).read_text(encoding="utf-8"))
        found = findings(validator, doc)
        failed |= bool(found)
        for f in found:
            print(json.dumps({"file": name, **f}, ensure_ascii=False))
        print(f"{name}: {'FAIL' if found else 'PASS'} ({len(found)} findings, {len(keys(found))} distinct rule@feature)", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
