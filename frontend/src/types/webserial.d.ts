// WebSerial API type declarations
interface SerialPort {
  open(options: SerialOptions): Promise<void>;
  readable: ReadableStream;
  writable: WritableStream;
  close(): Promise<void>;
}

interface SerialOptions {
  baudRate: number;
  dataBits?: number;
  stopBits?: number;
  parity?: string;
  bufferSize?: number;
  flowControl?: string;
}

interface Navigator {
  serial: {
    requestPort(): Promise<SerialPort>;
    getPorts(): Promise<SerialPort[]>;
  };
}
