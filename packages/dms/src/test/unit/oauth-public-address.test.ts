import { expect } from "chai";
import {
  isLoopbackAddress,
  isPublicAddress,
} from "../../implementations/dms-auth/oauth/public-address";

const PUBLIC_IPV4 = [
  "93.184.216.34",
  "8.8.8.8",
  "1.1.1.1",
  "9.255.255.255",
  "11.0.0.0",
  "100.63.255.255",
  "100.128.0.0",
  "126.255.255.255",
  "128.0.0.1",
  "169.253.255.255",
  "169.255.0.0",
  "172.15.255.255",
  "172.32.0.0",
  "192.0.1.1",
  "192.167.255.255",
  "192.169.0.0",
  "198.17.255.255",
  "198.20.0.0",
  "223.255.255.255",
];

const SPECIAL_USE_IPV4 = [
  "0.0.0.0",
  "0.255.255.255",
  "10.0.0.1",
  "10.255.255.255",
  "100.64.0.1",
  "100.127.255.255",
  "127.0.0.1",
  "127.255.255.254",
  "169.254.169.254",
  "172.16.0.1",
  "172.31.255.255",
  "192.0.0.1",
  "192.0.2.1",
  "192.88.99.1",
  "192.168.1.1",
  "198.18.0.1",
  "198.19.255.255",
  "198.51.100.1",
  "203.0.113.1",
  "224.0.0.1",
  "239.255.255.255",
  "240.0.0.1",
  "255.255.255.255",
];

describe("[unit] the address policy of a metadata document fetch", () => {
  it("passes a public IPv4 address, including the edges of each blocked range (fails if a range is too wide, such as 172.0.0.0/8 for 172.16.0.0/12)", () => {
    for (const address of PUBLIC_IPV4) {
      expect(isPublicAddress(address), address).to.equal(true);
    }
  });

  it("refuses every IPv4 special-use block of RFC 6890 (fails if a block is missing from the list)", () => {
    for (const address of SPECIAL_USE_IPV4) {
      expect(isPublicAddress(address), address).to.equal(false);
    }
  });

  it("passes global unicast IPv6 and nothing else (fails if only some of the IPv6 blocks are refused)", () => {
    for (const address of [
      "2606:4700::1111",
      "2001:4860:4860::8888",
      "2a00:1450:4001:81b::200e",
      "2400:cb00::1",
      "2001:200::1",
      "3ffe::1",
      "3fff:1000::1",
    ]) {
      expect(isPublicAddress(address), address).to.equal(true);
    }
    for (const address of [
      "::",
      "::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:93.184.216.34",
      "64:ff9b::a00:1",
      "64:ff9b::5db8:d822",
      "100::1",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "fec0::1",
      "ff02::1",
      "2001::1",
      "2001:1::1",
      "2001:db8::1",
      "2002:7f00:1::1",
      "3fff::1",
      "3fff:fff::1",
      "4000::1",
      "8000::1",
      "c000::1",
    ]) {
      expect(isPublicAddress(address), address).to.equal(false);
    }
  });

  it("checks an address against its own family's list only (fails if one shared list lets ::/3 block the IPv4 address 1.2.3.4 or 127.0.0.0/8 match ::ffff:127.0.0.1 by accident)", () => {
    expect(isPublicAddress("1.2.3.4")).to.equal(true);
    expect(isPublicAddress("::ffff:127.0.0.1")).to.equal(false);
    expect(isPublicAddress("::ffff:8.8.8.8")).to.equal(false);
  });

  it("refuses a host name and anything that is not an IP literal (fails if a name or a malformed address passes)", () => {
    for (const value of [
      "localhost",
      "example.com",
      "",
      "1.2.3",
      "1.2.3.4.5",
      "256.1.1.1",
      "2130706433",
      "0x7f.0.0.1",
      "[::1]",
      "93.184.216.34:443",
    ]) {
      expect(isPublicAddress(value), value).to.equal(false);
    }
  });

  it("names only 127.0.0.0/8 and ::1 loopback (fails if another private range or the IPv4-mapped form counts as loopback)", () => {
    for (const address of ["127.0.0.1", "127.9.9.9", "::1"]) {
      expect(isLoopbackAddress(address), address).to.equal(true);
    }
    for (const address of [
      "10.0.0.1",
      "169.254.169.254",
      "192.168.1.1",
      "93.184.216.34",
      "::",
      "fe80::1",
      "::ffff:127.0.0.1",
      "localhost",
    ]) {
      expect(isLoopbackAddress(address), address).to.equal(false);
    }
  });
});
