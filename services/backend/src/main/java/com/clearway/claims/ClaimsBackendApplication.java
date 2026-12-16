package com.clearway.claims;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class ClaimsBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(ClaimsBackendApplication.class, args);
    }
}
