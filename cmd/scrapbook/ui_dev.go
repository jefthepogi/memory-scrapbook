//go:build !embed

package main

import "net/http"

var embedded http.FileSystem
