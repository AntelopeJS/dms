/** A place as the Photon geocoder answers it. */
export interface PhotonProperties {
  name?: string;
  street?: string;
  housenumber?: string;
  postcode?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state?: string;
  country?: string;
  countrycode?: string;
}

const BOX_KEYWORD = /\s+(?:bo[iî]te|bus|box|bte)\s*\.?\s*/i;

const splitHouseNumber = (raw?: string) => {
  const value = (raw ?? "").trim();
  if (!value) return { houseNumber: "", boxNumber: "" };

  const keyword = value.split(BOX_KEYWORD);
  if (keyword.length > 1) {
    return {
      houseNumber: (keyword[0] ?? "").trim(),
      boxNumber: keyword.slice(1).join(" ").trim(),
    };
  }

  const slash = value.match(/^(.[^/]*)\/(.+)$/);
  if (slash) {
    return {
      houseNumber: (slash[1] ?? "").trim(),
      boxNumber: (slash[2] ?? "").trim(),
    };
  }

  return { houseNumber: value, boxNumber: "" };
};

/** The parts of a DMS address a place holds. */
export const mapPhotonFeature = (p: PhotonProperties) => {
  const { houseNumber, boxNumber } = splitHouseNumber(p.housenumber);
  return {
    streetName: p.street ?? p.name ?? "",
    houseNumber,
    boxNumber,
    postalCode: p.postcode ?? "",
    city: p.city ?? p.town ?? p.village ?? p.county ?? "",
    countrySubdivision: p.state ?? "",
    countryCode: (p.countrycode ?? "").toUpperCase(),
  };
};

/** A place on one line: its street, its locality, its country. */
export const formatPhotonLabel = (p: PhotonProperties): string => {
  const street = [p.street ?? p.name, p.housenumber].filter(Boolean).join(" ");
  const locality = [p.postcode, p.city ?? p.town ?? p.village]
    .filter(Boolean)
    .join(" ");
  return [street, locality, p.country].filter(Boolean).join(", ");
};
