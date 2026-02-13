from datetime import datetime
from typing import List
import re

from app.repositories.scholarship_repository import list_active_scholarships_for_year
from app.schemas.profile import ProfileInDB
from app.schemas.scholarship import ScholarshipInDB, ScholarshipPublic


def _age_matches(profile: ProfileInDB, scholarship: ScholarshipInDB) -> bool:
    """
    Age matching:

    - If the user has not provided an age, we do not filter on age.
    - Otherwise, we require that the user's age falls BETWEEN the scholarship's
      min_age and max_age (inclusive).
    - If min_age is None, we treat it as no lower bound.
    - If max_age is None, we treat it as 100 (per requirements).
    """
    if profile.age is None:
        return True

    user_age = profile.age

    # Lower bound: if not provided, no minimum.
    min_age = scholarship.min_age if scholarship.min_age is not None else None

    # Upper bound: if not provided, treat as 100.
    max_age = scholarship.max_age if scholarship.max_age is not None else 100

    if min_age is not None and user_age < min_age:
        return False

    if user_age > max_age:
        return False

    return True


def _citizenship_matches(profile: ProfileInDB, scholarship: ScholarshipInDB) -> bool:
    """
    Citizenship is one part of the matching query.

    Rules:
    - If the scholarship does not specify a citizenship requirement, it matches anyone.
    - If the profile has no citizenship set, it cannot match scholarships with a requirement.
    - When the profile is "US Citizen", it should match scholarships whose
      `citizenship_required` CONTAINS "US Citizen" (e.g., "US Citizen",
      "US Citizen or Permanent Resident") or equals "US or Eligible Non-Citizen"
      (and also "Any").
    - When the profile represents a non-US country (we map this to
      "US or Eligible Non-Citizen"), it should match scholarships whose
      `citizenship_required` is "Non-US Citizen", "Eligible Countries",
      "US or Eligible Non-Citizen", or "Any".
    - For any other explicit values, fall back to strict case-insensitive equality.
    """
    required = scholarship.citizenship_required
    if required is None:
        return True

    if profile.citizenship is None:
        return False

    profile_val = profile.citizenship.strip().lower()
    required_val = required.strip().lower()

    # Normalize common labels
    is_profile_us = profile_val in {"us citizen", "u.s. citizen"}
    # In our profile mapping, any non-US country is stored as
    # "US or Eligible Non-Citizen".
    is_profile_eligible_non_us = profile_val == "us or eligible non-citizen"

    # Scholarship-side markers:
    # - "contains 'US Citizen'" semantics for US-required awards.
    is_required_us = (
        "us citizen" in required_val
        or "u.s. citizen" in required_val
    )
    is_required_eligible_non_us = required_val == "us or eligible non-citizen"
    is_required_non_us = required_val in {"non-us citizen", "non us citizen"}
    is_required_eligible_countries = required_val == "eligible countries"
    is_required_any = required_val == "any"

    # Profile explicitly US Citizen:
    # - Match scholarships whose citizenship text contains "US Citizen"
    # - Also match scholarships requiring US or Eligible Non-Citizen
    # - And "Any" as a catch-all
    if is_profile_us:
        return (
            is_required_us
            or is_required_eligible_non_us
            or is_required_any
        )

    # Profile mapped from a non-US country:
    # - Match scholarships requiring Non-US Citizen
    # - Match scholarships requiring Eligible Countries
    # - Match scholarships requiring US or Eligible Non-Citizen
    # - And "Any" as a catch-all
    if is_profile_eligible_non_us:
        return (
            is_required_non_us
            or is_required_eligible_countries
            or is_required_eligible_non_us
            or is_required_any
        )

    # Fallback: strict equality for any other explicit values
    return profile_val == required_val


def _region_matches(profile: ProfileInDB, scholarship: ScholarshipInDB) -> bool:
    """
    Region / state is one part of the matching query.

    Rules:
    - If the scholarship has no eligible_regions, it matches any region.
    - If the profile has no region, it cannot match region-restricted scholarships.
    - Scholarship regions like "Global", "International", or "Any"
      match any profile region.
    - Scholarship region "All States" is treated as US-specific and only matches
      when the profile's citizenship corresponds to a US citizen.
    - Otherwise, we do a case-insensitive equality or substring comparison between
      the profile region and each eligible region to allow broader labels like
      "All States" vs "California" or "Midwest".
    """
    regions = scholarship.eligible_regions
    if not regions:
        return True
    if profile.region is None:
        return False

    profile_region = profile.region.strip().lower()
    if not profile_region:
        return False

    # Normalize citizenship for "All States" handling.
    profile_cit = (profile.citizenship or "").strip().lower()
    is_profile_us = profile_cit in {"us citizen", "u.s. citizen"}

    for r in regions:
        rv = r.strip().lower()
        if not rv:
            continue

        # Scholarship region that effectively means "no restriction" globally
        if rv in {"global", "international", "any"}:
            return True

        # "All States" should behave as a US-only region.
        if rv == "all states":
            if is_profile_us:
                return True
            # Non-US profiles should not match "All States" purely on region.
            continue

        if profile_region == rv:
            return True

        # Allow loose containment to handle broader geographic labels
        if profile_region in rv or rv in profile_region:
            return True

    return False


def _parse_income_value(raw: str) -> int | None:
    """
    Attempt to extract a numeric income value from a free-form string.

    Examples:
    - "<$40k"      -> 40000
    - "$80,000"    -> 80000
    - "90000"      -> 90000
    - "$40k–$80k"  -> 40000 (best-effort lower bound)
    """
    if not raw:
        return None

    # Try to capture the first number-like token
    # Strip everything except digits to approximate a number.
    cleaned = re.sub(r"[^\d]", "", raw)
    if not cleaned:
        return None

    try:
        return int(cleaned)
    except ValueError:
        return None


def _income_matches(profile: ProfileInDB, scholarship: ScholarshipInDB) -> bool:
    """
    Household income is one part of the matching query.

    Rules (per latest requirements):
    - If the scholarship does not specify an income band, it matches any profile.
    - If the profile has no income_range, it cannot match income-restricted scholarships.
    - Scholarship band "any":
      - Income is ignored; match purely on other criteria.
    - Scholarship band "low":
      - Match only if the user's income (parsed as a number) is LESS than 100,000.
      - If we cannot parse a number from the user's income string, we treat it
        as not matching "low".
    - Other bands:
      - Fall back to simple case-insensitive equality or substring checks
        between the band label and the user's income text.
    """
    band = scholarship.income_band_required
    if band is None:
        return True
    if profile.income_range is None:
        return False

    band_val = band.strip().lower()
    prof_val = profile.income_range.strip().lower()
    if not prof_val:
        return False

    # Band "any" → ignore income constraint.
    if band_val == "any":
        return True

    # Explicit low-income rule: numeric income < 100000
    if band_val == "low":
        numeric_income = _parse_income_value(prof_val)
        if numeric_income is None:
            # If we cannot parse a number, we cannot safely assume low income.
            return False
        return numeric_income < 100000

    # For other named bands, allow exact or loose text matching.
    if band_val == prof_val:
        return True

    if band_val in prof_val or prof_val in band_val:
        return True

    return False


def _major_matches(profile: ProfileInDB, scholarship: ScholarshipInDB) -> bool:
    """
    Intended major / field of study is one part of the matching query.

    Rules:
    - If the scholarship has no eligible_majors, it matches any major.
    - If the profile has no intended_major, it cannot match major-restricted scholarships.
    - The profile's intended_major field may contain ONE or MULTIPLE majors,
      stored as a comma-separated string (e.g., "Computer Science, Biology").
    - Scholarship majors like "Any" or "All" match any profile major.
    - Scholarship major "STEM" (or similar aggregate labels) matches majors that
      contain typical STEM keywords.
    - Otherwise, use case-insensitive equality or substring checks between the
      profile's major text and each eligible major. This means partial words in
      the profile (e.g., "Comp") can still match full majors (e.g., "Computer Science")
      as long as they are a substring.
    """
    majors = scholarship.eligible_majors
    if not majors:
        return True
    if profile.intended_major is None:
        return False

    raw_profile_major = profile.intended_major.strip()
    if not raw_profile_major:
        return False

    # Support multiple majors from a comma-separated string on the profile side.
    profile_majors = [
        part.strip().lower()
        for part in raw_profile_major.split(",")
        if part and part.strip()
    ]
    if not profile_majors:
        return False

    for profile_major in profile_majors:
        for m in majors:
            mv = m.strip().lower()
            if not mv:
                continue

            if mv in {"any", "all"}:
                return True

            if mv == profile_major:
                return True

            # Handle STEM umbrella labels
            if mv == "stem":
                if any(
                    kw in profile_major
                    for kw in [
                        "science",
                        "technology",
                        "engineering",
                        "math",
                        "stem",
                    ]
                ):
                    return True

            # Loose containment for related labels and partial words,
            # e.g., "computer science" vs "cs" or "comp".
            if profile_major in mv or mv in profile_major:
                return True

    return False


def _scholarship_matches_profile(
    profile: ProfileInDB,
    scholarship: ScholarshipInDB,
    current_year: int,
) -> bool:
    # Must be active and for the current year (FR-002/FR-003)
    if not scholarship.is_active:
        return False
    if scholarship.year is not None and scholarship.year != current_year:
        return False

    if not _age_matches(profile, scholarship):
        return False
    if not _citizenship_matches(profile, scholarship):
        return False
    if not _region_matches(profile, scholarship):
        return False
    if not _income_matches(profile, scholarship):
        return False
    if not _major_matches(profile, scholarship):
        return False

    return True


async def match_scholarships_for_profile(profile: ProfileInDB) -> List[ScholarshipPublic]:
    """
    Run the core Sprint 2 matching rules against the scholarship catalog
    for the current application year.

    - Filters to active scholarships.
    - Filters to the current calendar year (based on UTC now).
    - Applies age, citizenship, region, income band, and major rules.
    """
    current_year = datetime.utcnow().year
    candidates: List[ScholarshipInDB] = await list_active_scholarships_for_year(
        current_year
    )

    matched: List[ScholarshipPublic] = []
    for s in candidates:
        if _scholarship_matches_profile(profile, s, current_year):
            matched.append(
                ScholarshipPublic(
                    id=s.id,
                    name=s.name,
                    provider=s.provider,
                    description=s.description,
                    award_amount=s.award_amount,
                    currency=s.currency,
                    deadline_at=s.deadline_at,
                    year=s.year,
                    is_active=s.is_active,
                    min_age=s.min_age,
                    max_age=s.max_age,
                    citizenship_required=s.citizenship_required,
                    eligible_regions=s.eligible_regions,
                    eligible_majors=s.eligible_majors,
                    income_band_required=s.income_band_required,
                    requirements=s.requirements,
                    application_url=s.application_url,
                    created_at=s.created_at,
                    updated_at=s.updated_at,
                )
            )

    return matched