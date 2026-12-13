import type { RouteDraftRequest } from "../../shared/route-draft.js";

export function routeDraftArgs(vault: string, request: RouteDraftRequest): string[] {
  switch (request.kind) {
    case "route.drafts":
      return ["list", vault, "--json"];
    case "route.show":
      return ["show", vault, request.slug, "--today", request.today, "--json"];
    case "route.candidates":
      return ["candidates", vault, "--subject", request.subject, "--json"];
    case "route.fromRoute":
      return ["from-route", vault, "--slug", request.slug, "--json"];
    case "route.setMaterial":
      return setMaterialArgs(vault, request);
    case "route.unsetMaterial":
      return ["unset-material", vault, request.slug, "--subject", request.subject, "--json"];
    case "route.setShape":
      return setShapeArgs(vault, request);
    case "route.accept":
      return ["accept", vault, request.slug, "--today", request.today, "--json"];
    case "route.drop":
      return ["drop", vault, request.slug, "--json"];
  }
}

type SetShapeRequest = Extract<RouteDraftRequest, { kind: "route.setShape" }>;

function setShapeArgs(vault: string, request: SetShapeRequest): string[] {
  const shape = request.shape;
  const args = [
    "set-shape",
    vault,
    request.slug,
    "--cycle-weeks",
    String(shape.cycleWeeks),
    "--deep-per-week",
    String(shape.deepPerWeek),
  ];
  if (shape.recovery === null) {
    args.push("--no-recovery");
  } else {
    args.push(
      "--recovery-every",
      String(shape.recovery.every),
      "--recovery-weeks",
      String(shape.recovery.weeks),
    );
  }
  args.push("--json");
  return args;
}

type SetMaterialRequest = Extract<RouteDraftRequest, { kind: "route.setMaterial" }>;

function setMaterialArgs(vault: string, request: SetMaterialRequest): string[] {
  const material = request.material;
  const args = [
    "set-material",
    vault,
    request.slug,
    "--subject",
    material.subject,
    "--title",
    material.title,
  ];
  if (material.shelf !== null) {
    args.push("--shelf", material.shelf);
  } else if (material.ref !== null) {
    args.push("--ref", material.ref);
  }
  if (material.practice !== null) args.push("--practice", material.practice);
  if (material.lessons !== null) args.push("--lessons", String(material.lessons));
  args.push("--json");
  return args;
}
