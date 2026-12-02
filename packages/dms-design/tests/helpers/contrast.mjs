/**
 * @param {string} hex
 * @returns {number}
 */
const luminance = (hex) => {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/**
 * The WCAG 2 contrast ratio of two opaque sRGB colors.
 *
 * @param {string} first
 * @param {string} second
 * @returns {number}
 */
export const contrast = (first, second) => {
  const [high = 0, low = 0] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a,
  );
  return (high + 0.05) / (low + 0.05);
};
