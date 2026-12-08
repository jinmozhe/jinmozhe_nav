import * as admin from "./admin";
import * as navigation from "./navigation";

export * from "./admin";
export * from "./navigation";

export const schema = {
  ...admin,
  ...navigation,
};
