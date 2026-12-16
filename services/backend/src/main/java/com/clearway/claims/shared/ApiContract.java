package com.clearway.claims.shared;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.IntegerSchema;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.ObjectSchema;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.method.HandlerMethod;

/** Adds to the generated OpenAPI document what the method signatures do not show: sign-in, roles and errors. */
@Configuration
class ApiContract {

    private static final Pattern ROLE = Pattern.compile("'([A-Z]+)'");

    @Bean
    OpenAPI contract() {
        Schema<?> problem = new ObjectSchema().description("RFC 9457 problem details")
                .addProperty("title", new StringSchema())
                .addProperty("status", new IntegerSchema())
                .addProperty("detail", new StringSchema().description("Safe to show to the user"))
                .addProperty("instance", new StringSchema())
                .addProperty("errors", new ObjectSchema().additionalProperties(new StringSchema())
                        .description("Message per field. Only present when the request body is invalid."));
        return new OpenAPI()
                .info(new Info().title("Clearway Claims API").version("1.0.0"))
                .servers(List.of(new Server().url("http://localhost:8080")))
                .components(new Components().addSchemas("Problem", problem)
                        .addSecuritySchemes("session", new SecurityScheme().type(SecurityScheme.Type.HTTP)
                                .scheme("bearer").bearerFormat("JWT")));
    }

    @Bean
    OperationCustomizer rolesAndModule() {
        return (operation, handler) -> {
            String module = handler.getBeanType().getPackageName();
            operation.setTags(List.of(module.substring(module.lastIndexOf('.') + 1)));
            PreAuthorize rule = rule(handler);
            if (rule != null) {
                operation.setDescription("Roles: " + ROLE.matcher(rule.value()).results()
                        .map(match -> match.group(1)).collect(Collectors.joining(", ")));
                error(operation, "403", "The role does not allow this");
            }
            return operation;
        };
    }

    @Bean
    OpenApiCustomizer signInAndErrors() {
        return api -> api.getPaths().forEach((path, item) -> item.readOperationsMap().forEach((method, operation) -> {
            boolean signIn = path.startsWith("/api/auth/");
            boolean oneClaim = path.startsWith("/api/claims/{id}");
            boolean changes = operation.getRequestBody() != null;
            if (changes || operation.getParameters() != null) {
                error(operation, "400", "The request is invalid");
            }
            if (!signIn) {
                operation.addSecurityItem(new SecurityRequirement().addList("session"));
                error(operation, "401", "Not signed in, or the session has ended");
            } else if (changes) {
                error(operation, "401", "The sign-in details are wrong");
            }
            if (oneClaim) {
                error(operation, "404", "The claim does not exist, or this user may not see it");
            }
            if (oneClaim && changes) {
                error(operation, "409", "The claim changed, or its status does not allow this");
            }
            if (changes && (path.equals("/api/auth/login") || path.equals("/api/assistant"))) {
                error(operation, "429", "Too many attempts");
            }
        }));
    }

    private static PreAuthorize rule(HandlerMethod handler) {
        var onMethod = AnnotatedElementUtils.findMergedAnnotation(handler.getMethod(), PreAuthorize.class);
        return onMethod != null ? onMethod
                : AnnotatedElementUtils.findMergedAnnotation(handler.getBeanType(), PreAuthorize.class);
    }

    private static void error(Operation operation, String status, String description) {
        operation.getResponses().addApiResponse(status, new ApiResponse().description(description)
                .content(new Content().addMediaType("application/problem+json",
                        new MediaType().schema(new Schema<>().$ref("#/components/schemas/Problem")))));
    }
}
