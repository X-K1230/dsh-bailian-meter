export type ValueParser = (value: unknown) => unknown;
export interface ResultSchema {
    parse: ValueParser;
}
export interface ResultCodec {
    mode: "strict";
    typeSymbol: string;
    create: () => ResultSchema;
    encode?: (value: unknown) => unknown;
    decode?: (value: unknown) => unknown;
}
export interface Invocation {
    id: string;
    service: "bailianMeter";
    namespace: "bailianMeter";
    method: string;
    invocation: {
        kind: "direct";
    };
    parameters: unknown[];
    result: ResultCodec;
}
export interface HostManifest {
    package: string;
    face: "host";
    schemas: unknown[];
    invocations: Invocation[];
    model: {
        services: unknown[];
        events: unknown[];
        objects: unknown[];
    };
}
export declare const TYPERT: HostManifest;
