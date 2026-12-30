declare module "2fa" {
  export function generateKey(
    length: number,
    cb: (err: Error | null, key: string) => void,
  ): void;

  export function generateCode(key: string, counter?: number): string;

  export function generateUrl(
    issuer: string,
    account: string,
    key: string,
  ): string;
  interface GoogleQrOptions {
    /** qr-image options; the result is always a PNG. */
    size?: number;
    margin?: number;
  }

  export function generateGoogleQR(
    issuer: string,
    account: string,
    key: string,
    opts: GoogleQrOptions,
    cb: (err: Error | null, dataUrl: string) => void,
  ): void;
}
