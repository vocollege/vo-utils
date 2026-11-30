import {
  ApolloClient,
  ApolloLink,
  HttpLink,
  InMemoryCache,
  Observable,
  from,
  split,
} from "@apollo/client";
// @ts-ignore apollo-upload-client v18 publishes this as an exported ESM module without bundled declarations.
import createUploadLink from "apollo-upload-client/createUploadLink.mjs";
import VoAuth from "../VoAuth";
import { requestTimeoutLink } from "./RequestTimeoutLink";
import VoGroups from "../VoGroups";
import VoConfig from "../VoConfig";
import { localStorage } from "../VoHelpers";
import { GeneralObject } from "../../global";


class GraphClient {
  static createGraphClient(
    url: string,
    uploadLink = false,
    params: GeneralObject = {}
  ) {
    let httpLink;

    if (!uploadLink) {
      // Create a httpLink to send GraphQL operations over HTTP.
      httpLink = new HttpLink({ uri: url });
    } else {
      // Create a Apollo Link capable of file uploads.
      httpLink = createUploadLink({ uri: url });
    }

    // Get other Apollo Links.
    // const links = this.getGraphClientLinks(getToken, refreshToken);
    const links = this.getGraphClientLinks(params);

    return new ApolloClient({
      cache: new InMemoryCache({
        typePolicies: {
          // A signer's printed name belongs to the document field, even when the author has the same user ID.
          CertDocumentUser: { keyFields: false },
          Education: {
            keyFields: (object, context) => {
              if (!object.hasOwnProperty("pivot")) {
                return ["id"];
              }
              return [
                "id",
                "pivot",
                ["education_usage_id", "education_usage_type", "field"],
              ];
            },
          },

          ValidigGeneralSurveyRow: {
            fields: {
              options: {
                read(existing) {
                  return existing ? JSON.parse(existing) : existing;
                },
              },
            },
          },
        },
      }),
      link: from([
        requestTimeoutLink(params.requestTimeoutMs ?? (uploadLink ? 120000 : 45000)),
        links.errorLink,
        links.authLink,
        links.omitTypenameLink,
        links.transformVariablesLink,
        httpLink,
      ]),
    });
  }

  static getGraphClientLinks(params: GeneralObject = {}) {
    // Create an errorLink to handle errors, e.g. when the token has expired
    // and has to be renewed. This works as an interceptor for GraphQL calls.
    // Own the retry subscription: older supported Apollo versions do not
    // unsubscribe the observable returned by onError when its caller cancels.
    const errorLink = new ApolloLink((operation, forward) => new Observable(observer => {
      let active = true;
      let subscription: any;
      let refreshing = false;
      const refresh = () => {
        refreshing = true;
        const failedToken = String(operation.getContext().headers?.Authorization || "").replace(/^Bearer /, "");
        VoAuth.refreshToken(failedToken).then((token: any) => {
          if (!active) return;
          refreshing = false;
          operation.setContext({ headers: {
            ...operation.getContext().headers,
            Authorization: `Bearer ${token.access_token}`,
          } });
          start(true);
        }).catch(error => {
          if (!active) return;
          observer.error(error);
          void VoAuth.handleAuthFailure(error);
        });
      };
      const start = (retried = false) => {
        subscription = forward(operation).subscribe({
          next: result => {
            if (!active) return;
            if (!retried && result.errors?.some(error => error.message === "Unauthenticated.")) {
              refresh();
            } else {
              observer.next(result);
            }
          },
          error: error => {
            if (!active) return;
            if (!retried && error?.result?.errors?.some((item: any) => item.message === "Unauthenticated.")) {
              refresh();
            } else {
              observer.error(error);
            }
          },
          complete: () => { if (active && !refreshing) observer.complete(); },
        });
      };
      start();
      return () => {
        active = false;
        subscription?.unsubscribe();
      };
    }));

    // Create authLink that ensures that all calls include
    // the access token.
    const authLink = new ApolloLink((operation, forward) => {
      const token = params.token || VoAuth.getToken();
      const currentHeaders = operation.getContext().headers;
      let groupId = "";
      if (params.group) {
        groupId = params.group;
      } else {
        const currentGroup = VoGroups.getCurrent(true);
        groupId = currentGroup ? currentGroup.id : "";
      }

      let masquerade: any = localStorage.get(VoConfig.get.MASQUERADE_USER);

      if (masquerade) {
        masquerade = JSON.parse(masquerade);
      }

      let userLicensee: any = localStorage.get(VoConfig.get.USER_LICENSEE);

      if (userLicensee) {
        userLicensee = JSON.parse(userLicensee);
      }

      let userPlatform: any = localStorage.get(VoConfig.get.USER_PLATFORM);

      if (userPlatform) {
        userPlatform = JSON.parse(userPlatform);
      }

      operation.setContext(() => ({
        ...currentHeaders,
        headers: {
          Authorization: token
            ? `Bearer ${token.access_token}`
            : "",
          VoGroup: groupId,
          ...(masquerade && { VoMasquerade: masquerade?.id }),
          ...(userLicensee && { VoLicensee: userLicensee?.id }),
          ...(userPlatform && { VoPlatform: userPlatform?.id }),
        },
      }));
      return forward(operation);
    });

    const omitTypenameLink = new ApolloLink((operation, forward) => {
      if (operation.variables) {
        operation.variables = JSON.parse(
          JSON.stringify(operation.variables),
          (key, value) => (key === "__typename" ? undefined : value)
        );
      }
      return forward(operation);
    });

    const transformVariablesLink = new ApolloLink((operation, forward) => {
      const { operationName, variables } = operation;

      switch (operationName) {
        // Manipulate fields on GeneralSurvey.
        case "CreateGeneralSurvey":
        case "UpdateGeneralSurvey":
          Object.keys(variables.input)
            .filter((key: string) => Array.isArray(variables.input[key]))
            .map((key: string) => {
              variables.input[key]
                .filter((v: GeneralObject) => v?.options)
                .map((v: GeneralObject) => {
                  if (v.options) {
                    v.options = JSON.stringify(v.options);
                  }
                });
            });
          break;
      }
      return forward(operation);
    });

    return {
      errorLink,
      authLink,
      omitTypenameLink,
      transformVariablesLink,
    };
  }

}

export default GraphClient;
