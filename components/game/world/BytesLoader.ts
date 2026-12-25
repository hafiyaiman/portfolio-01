import { FileLoader } from "three";

/** Loads binary files. useLoader shares one loader per class, so changing a plain FileLoader would change the files other components read as text. */
export class BytesLoader extends FileLoader {
  constructor(...options: ConstructorParameters<typeof FileLoader>) {
    super(...options);
    this.setResponseType("arraybuffer");
  }
}
