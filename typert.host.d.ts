export type ValueParser = (value: unknown) => unknown;
export interface ResultCodec {
    mode: "strict";
    typeSymbol: string;
    create: () => {
        parse: ValueParser;
    };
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
