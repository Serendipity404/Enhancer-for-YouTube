import { unsafeWindow } from "$";
import { settings } from "./store";
import { processResponse } from "./media-policy";
export function installCodecs() {
  const page = unsafeWindow as unknown as Window & typeof globalThis;
  const { JSON, Response, HTMLMediaElement, MediaSource } = page;
  const clean = (value: any) =>
    processResponse(value, !!settings.blockHfr, !!settings.blockWebm);
  const originalParse = JSON.parse;
  const parse: typeof JSON.parse = function (text, reviver) {
    return clean(originalParse(text, reviver));
  };
  JSON.parse = parse;
  const json = Response.prototype.json;
  const wrapped = async function (this: Response) {
    return clean(await json.call(this));
  };
  Response.prototype.json = wrapped;
  const canPlay = HTMLMediaElement.prototype.canPlayType;
  const can = function (this: HTMLMediaElement, type: string) {
    return settings.blockWebm && /webm|vp0?9|av01/i.test(type)
      ? ""
      : canPlay.call(this, type);
  };
  HTMLMediaElement.prototype.canPlayType = can;
  const mse = window.MediaSource?.isTypeSupported;
  const support = (type: string) =>
    settings.blockWebm && /webm|vp0?9|av01/i.test(type)
      ? false
      : mse.call(MediaSource, type);
  MediaSource.isTypeSupported = support;
  let response = (page as any).ytInitialPlayerResponse;
  const descriptor = Object.getOwnPropertyDescriptor(
    page,
    "ytInitialPlayerResponse",
  );
  if (!descriptor || descriptor.configurable)
    Object.defineProperty(page, "ytInitialPlayerResponse", {
      configurable: true,
      enumerable: true,
      get: () => response,
      set: (value) => {
        response = clean(value);
      },
    });
  return () => {
    if (JSON.parse === parse) JSON.parse = originalParse;
    if (Response.prototype.json === wrapped) Response.prototype.json = json;
    if (HTMLMediaElement.prototype.canPlayType === can)
      HTMLMediaElement.prototype.canPlayType = canPlay;
    if (MediaSource.isTypeSupported === support)
      MediaSource.isTypeSupported = mse;
    if (!descriptor || descriptor.configurable)
      Object.defineProperty(
        page,
        "ytInitialPlayerResponse",
        descriptor ?? { configurable: true, writable: true, value: response },
      );
  };
}
